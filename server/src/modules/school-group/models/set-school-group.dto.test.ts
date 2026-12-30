import { BadRequestException } from "@nestjs/common"
import { MAX_SCHOOL_GROUP_TREE_DEPTH } from "modules/school-group/models/school-group-item"
import { SetSchoolGroupDto } from "modules/school-group/models/set-school-group.dto"
import { CustomValidationPipe } from "modules/shared/pipes/custom-validation.pipe"

describe("SetSchoolGroupDto validation (IsSchoolGroupTree)", () => {
  const pipe = new CustomValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  })

  const validate = (payload: unknown) =>
    pipe.transform(payload, {
      type: "body",
      metatype: SetSchoolGroupDto,
    }) as Promise<SetSchoolGroupDto>

  it("accepts valid nested trees, empty arrays, and optional children", async () => {
    const valid = {
      groups: [
        {
          text: "Licence 1",
          value: "100",
          children: [
            { text: "Groupe A", value: "101", children: [] },
            { text: "Groupe B", value: "102" },
          ],
        },
      ],
      icalUrl: "https://ade.example.fr/cal.jsp",
    }

    const result = await validate(valid)
    expect(result).toBeInstanceOf(SetSchoolGroupDto)
    expect(result.groups).toEqual(valid.groups)
    expect(result.icalUrl).toBe(valid.icalUrl)

    await expect(
      validate({ groups: [], icalUrl: "https://ade.example.fr/cal.jsp" }),
    ).resolves.toMatchObject({ groups: [] })
  })

  it("accepts trees up to MAX_SCHOOL_GROUP_TREE_DEPTH and rejects deeper trees without stack overflow", async () => {
    const buildChain = (depth: number) => {
      let current: Record<string, unknown> = {
        text: "Leaf",
        value: "leaf",
        children: [],
      }
      for (let level = 1; level < depth; level++) {
        current = {
          text: `Level ${level}`,
          value: String(level),
          children: [current],
        }
      }
      return current
    }

    const atLimit = await validate({
      groups: [buildChain(MAX_SCHOOL_GROUP_TREE_DEPTH)],
      icalUrl: "https://ade.example.fr/cal.jsp",
    })
    expect(atLimit.groups).toHaveLength(1)

    await expect(
      validate({
        groups: [buildChain(MAX_SCHOOL_GROUP_TREE_DEPTH + 1)],
        icalUrl: "https://ade.example.fr/cal.jsp",
      }),
    ).rejects.toThrow(BadRequestException)

    await expect(
      validate({
        groups: [buildChain(600)],
        icalUrl: "https://ade.example.fr/cal.jsp",
      }),
    ).rejects.toThrow(BadRequestException)
  })

  it("rejects cyclic and shared-object school group trees", async () => {
    const selfCycle: Record<string, unknown> = {
      text: "Self",
      value: "1",
      children: [],
    }
    selfCycle.children = [selfCycle]
    await expect(
      validate({
        groups: [selfCycle],
        icalUrl: "https://ade.example.fr/cal.jsp",
      }),
    ).rejects.toThrow(BadRequestException)

    const nodeA: Record<string, unknown> = {
      text: "A",
      value: "a",
      children: [],
    }
    const nodeB: Record<string, unknown> = {
      text: "B",
      value: "b",
      children: [nodeA],
    }
    nodeA.children = [nodeB]
    await expect(
      validate({
        groups: [nodeA],
        icalUrl: "https://ade.example.fr/cal.jsp",
      }),
    ).rejects.toThrow(BadRequestException)

    const sharedLeaf = { text: "Shared", value: "s", children: [] }
    await expect(
      validate({
        groups: [
          { text: "Root", value: "r", children: [sharedLeaf, sharedLeaf] },
        ],
        icalUrl: "https://ade.example.fr/cal.jsp",
      }),
    ).rejects.toThrow(BadRequestException)
  })

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["object", { text: "A", value: "1", children: [] }],
    ["string", "not-an-array"],
    ["number", 42],
  ])("rejects non-array groups (%s)", async (_label, groups) => {
    await expect(
      validate({ groups, icalUrl: "https://ade.example.fr/cal.jsp" }),
    ).rejects.toThrow(BadRequestException)
  })

  it.each([
    ["missing text", [{ value: "1", children: [] }]],
    ["non-string text", [{ text: 123, value: "1", children: [] }]],
    ["missing value", [{ text: "A", children: [] }]],
    ["non-string value", [{ text: "A", value: 123, children: [] }]],
    ["null node", [null]],
    ["array node", [[]]],
    ["non-array children (null)", [{ text: "A", value: "1", children: null }]],
    ["non-array children (object)", [{ text: "A", value: "1", children: {} }]],
    [
      "deeply nested invalid child",
      [
        {
          text: "Root",
          value: "1",
          children: [
            {
              text: "Mid",
              value: "2",
              children: [{ text: "Bad", value: 999, children: [] }],
            },
          ],
        },
      ],
    ],
  ])("rejects invalid tree shape: %s", async (_label, groups) => {
    await expect(
      validate({ groups, icalUrl: "https://ade.example.fr/cal.jsp" }),
    ).rejects.toThrow(BadRequestException)
  })

  it("rejects unknown properties on root DTO and on nested nodes (forbidNonWhitelisted parity)", async () => {
    await expect(
      validate({
        groups: [{ text: "A", value: "1", children: [] }],
        icalUrl: "https://ade.example.fr/cal.jsp",
        extraRoot: true,
      }),
    ).rejects.toThrow(BadRequestException)

    await expect(
      validate({
        groups: [{ text: "A", value: "1", children: [], extraNode: "nope" }],
        icalUrl: "https://ade.example.fr/cal.jsp",
      }),
    ).rejects.toThrow(BadRequestException)

    await expect(
      validate({
        groups: [
          {
            text: "Root",
            value: "1",
            children: [{ text: "Child", value: "2", children: [], sneaky: 1 }],
          },
        ],
        icalUrl: "https://ade.example.fr/cal.jsp",
      }),
    ).rejects.toThrow(BadRequestException)
  })

  it("rejects sparse arrays, prototype-polluting keys, and non-plain objects inside groups", async () => {
    const sparse = new Array(2)
    sparse[0] = { text: "A", value: "1", children: [] }
    await expect(
      validate({ groups: sparse, icalUrl: "https://ade.example.fr/cal.jsp" }),
    ).rejects.toThrow(BadRequestException)

    const withProto = JSON.parse(
      '{"groups":[{"text":"A","value":"1","__proto__":{"polluted":true}}],"icalUrl":"https://ade.example.fr/cal.jsp"}',
    )
    await expect(validate(withProto)).rejects.toThrow(BadRequestException)

    await expect(
      validate({
        groups: [Buffer.from("binary")],
        icalUrl: "https://ade.example.fr/cal.jsp",
      }),
    ).rejects.toThrow(BadRequestException)
  })
})
