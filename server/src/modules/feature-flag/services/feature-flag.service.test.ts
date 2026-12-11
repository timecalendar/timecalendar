import { Test, TestingModule } from "@nestjs/testing"
import { Client, getOpenFeatureClientToken } from "@openfeature/nestjs-sdk"
import { InMemoryProvider, OpenFeature } from "@openfeature/server-sdk"
import { FEATURE_FLAGS } from "modules/feature-flag/feature-flags"
import { FeatureFlagService } from "./feature-flag.service"

describe("FeatureFlagService", () => {
  let service: FeatureFlagService
  let mockClient: jest.Mocked<Client>

  beforeEach(async () => {
    mockClient = {
      getBooleanValue: jest.fn(),
    } as any

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FeatureFlagService,
        {
          provide: getOpenFeatureClientToken(),
          useValue: mockClient,
        },
      ],
    }).compile()

    service = module.get<FeatureFlagService>(FeatureFlagService)
  })

  describe("evaluateFlag", () => {
    it("should return the evaluated flag value when client succeeds", async () => {
      // Arrange
      const key = "test-flag"
      const defaultValue = false
      const context = { userId: "123" }
      const expectedResult = true
      mockClient.getBooleanValue.mockResolvedValue(expectedResult)

      // Act
      const result = await service.evaluateFlag(key, defaultValue, context)

      // Assert
      expect(result).toBe(expectedResult)
      expect(mockClient.getBooleanValue).toHaveBeenCalledWith(
        key,
        defaultValue,
        context,
      )
      expect(mockClient.getBooleanValue).toHaveBeenCalledTimes(1)
    })

    it("should return default value when client throws an error", async () => {
      // Arrange
      const key = "test-flag"
      const defaultValue = true
      const context = { userId: "123" }
      const error = new Error("OpenFeature error")
      mockClient.getBooleanValue.mockRejectedValue(error)

      // Act
      const result = await service.evaluateFlag(key, defaultValue, context)

      // Assert
      expect(result).toBe(defaultValue)
      expect(mockClient.getBooleanValue).toHaveBeenCalledWith(
        key,
        defaultValue,
        context,
      )
      expect(mockClient.getBooleanValue).toHaveBeenCalledTimes(1)
    })

    it("should use default parameters when not provided", async () => {
      // Arrange
      const key = "test-flag"
      const expectedResult = false
      mockClient.getBooleanValue.mockResolvedValue(expectedResult)

      // Act
      const result = await service.evaluateFlag(key)

      // Assert
      expect(result).toBe(expectedResult)
      expect(mockClient.getBooleanValue).toHaveBeenCalledWith(key, false, {})
      expect(mockClient.getBooleanValue).toHaveBeenCalledTimes(1)
    })

    it("should use provided default value when context is not provided", async () => {
      // Arrange
      const key = "test-flag"
      const defaultValue = true
      const expectedResult = true
      mockClient.getBooleanValue.mockResolvedValue(expectedResult)

      // Act
      const result = await service.evaluateFlag(key, defaultValue)

      // Assert
      expect(result).toBe(expectedResult)
      expect(mockClient.getBooleanValue).toHaveBeenCalledWith(
        key,
        defaultValue,
        {},
      )
      expect(mockClient.getBooleanValue).toHaveBeenCalledTimes(1)
    })
  })

  describe("evaluateFlags", () => {
    it("should return evaluated values for all flags when client succeeds", async () => {
      // Arrange
      const keys = ["flag1", "flag2", "flag3"]
      const context = { userId: "123", role: "admin" }
      mockClient.getBooleanValue
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true)

      // Act
      const result = await service.evaluateFlags(keys, context)

      // Assert
      expect(result).toEqual({
        flag1: true,
        flag2: false,
        flag3: true,
      })
      expect(mockClient.getBooleanValue).toHaveBeenCalledTimes(3)
      expect(mockClient.getBooleanValue).toHaveBeenNthCalledWith(
        1,
        "flag1",
        false,
        context,
      )
      expect(mockClient.getBooleanValue).toHaveBeenNthCalledWith(
        2,
        "flag2",
        false,
        context,
      )
      expect(mockClient.getBooleanValue).toHaveBeenNthCalledWith(
        3,
        "flag3",
        false,
        context,
      )
    })

    it("should return default values for flags that fail evaluation", async () => {
      // Arrange
      const keys = ["flag1", "flag2", "flag3"]
      const context = { userId: "123" }
      mockClient.getBooleanValue
        .mockResolvedValueOnce(true)
        .mockRejectedValueOnce(new Error("Network error"))
        .mockResolvedValueOnce(false)

      // Act
      const result = await service.evaluateFlags(keys, context)

      // Assert
      expect(result).toEqual({
        flag1: true,
        flag2: false, // default value used due to error
        flag3: false,
      })
      expect(mockClient.getBooleanValue).toHaveBeenCalledTimes(3)
    })

    it("should return empty object when no keys are provided", async () => {
      // Arrange
      const keys: string[] = []
      const context = { userId: "123" }

      // Act
      const result = await service.evaluateFlags(keys, context)

      // Assert
      expect(result).toEqual({})
      expect(mockClient.getBooleanValue).not.toHaveBeenCalled()
    })

    it("should use empty context when not provided", async () => {
      // Arrange
      const keys = ["flag1", "flag2"]
      mockClient.getBooleanValue
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false)

      // Act
      const result = await service.evaluateFlags(keys)

      // Assert
      expect(result).toEqual({
        flag1: true,
        flag2: false,
      })
      expect(mockClient.getBooleanValue).toHaveBeenCalledTimes(2)
      expect(mockClient.getBooleanValue).toHaveBeenNthCalledWith(
        1,
        "flag1",
        false,
        {},
      )
      expect(mockClient.getBooleanValue).toHaveBeenNthCalledWith(
        2,
        "flag2",
        false,
        {},
      )
    })

    it("should handle single flag evaluation", async () => {
      // Arrange
      const keys = ["single-flag"]
      const context = { environment: "production" }
      mockClient.getBooleanValue.mockResolvedValueOnce(true)

      // Act
      const result = await service.evaluateFlags(keys, context)

      // Assert
      expect(result).toEqual({
        "single-flag": true,
      })
      expect(mockClient.getBooleanValue).toHaveBeenCalledTimes(1)
      expect(mockClient.getBooleanValue).toHaveBeenCalledWith(
        "single-flag",
        false,
        context,
      )
    })
  })
})

describe("FeatureFlagService with a real OpenFeature client", () => {
  const variantFlag = {
    key: "onboarding-copy",
    variants: ["short", "long"],
    defaultValue: "long",
  } as const
  let service: FeatureFlagService

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FeatureFlagService,
        {
          provide: getOpenFeatureClientToken(),
          useValue: OpenFeature.getClient(),
        },
      ],
    }).compile()
    service = module.get(FeatureFlagService)
  })

  afterEach(async () => {
    await OpenFeature.clearProviders()
  })

  const useFlags = (flags: ConstructorParameters<typeof InMemoryProvider>[0]) =>
    OpenFeature.setProviderAndWait(new InMemoryProvider(flags))

  describe("isEnabled", () => {
    it("returns an enabled flag's value", async () => {
      await useFlags({
        "export-guides-v1": {
          disabled: false,
          variants: { on: true, off: false },
          defaultVariant: "on",
        },
      })

      expect(await service.isEnabled(FEATURE_FLAGS.exportGuidesV1)).toBe(true)
    })

    it("returns the registry default for a disabled flag", async () => {
      await useFlags({
        "cotto-feedback": {
          disabled: true,
          variants: { on: true, off: false },
          defaultVariant: "on",
        },
      })

      expect(
        await service.isEnabled({ key: "cotto-feedback", defaultValue: false }),
      ).toBe(false)
      expect(
        await service.isEnabled({ key: "cotto-feedback", defaultValue: true }),
      ).toBe(true)
    })

    it("targets on the evaluation context", async () => {
      await useFlags({
        "cotto-feedback": {
          disabled: false,
          variants: { on: true, off: false },
          defaultVariant: "off",
          contextEvaluator: (context) =>
            context.targetingKey === "calendar-1" ? "on" : "off",
        },
      })
      const flag = { key: "cotto-feedback", defaultValue: false }

      expect(
        await service.isEnabled(flag, { targetingKey: "calendar-1" }),
      ).toBe(true)
      expect(
        await service.isEnabled(flag, { targetingKey: "calendar-2" }),
      ).toBe(false)
    })

    it("returns the registry default when no provider is set", async () => {
      expect(
        await service.isEnabled({ key: "unknown", defaultValue: true }),
      ).toBe(true)
      expect(await service.isEnabled(FEATURE_FLAGS.exportGuidesV1)).toBe(false)
    })
  })

  describe("getVariant", () => {
    it("returns the matched variant", async () => {
      await useFlags({
        "onboarding-copy": {
          disabled: false,
          variants: { short: "short", long: "long" },
          defaultVariant: "short",
        },
      })

      expect(await service.getVariant(variantFlag)).toBe("short")
    })

    it("returns the default for a variant the code does not know", async () => {
      await useFlags({
        "onboarding-copy": {
          disabled: false,
          variants: { experimental: "experimental" },
          defaultVariant: "experimental",
        },
      })

      expect(await service.getVariant(variantFlag)).toBe("long")
    })

    it("returns the default for a missing flag", async () => {
      await useFlags({})

      expect(await service.getVariant(variantFlag)).toBe("long")
    })
  })
})
