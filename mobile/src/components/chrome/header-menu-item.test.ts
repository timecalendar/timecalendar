import { headerMenuItem } from "./header-menu-item"

describe("headerMenuItem", () => {
  it("maps a MenuAction tree to a native UIMenu bar item", () => {
    const onPressAction = jest.fn()
    const item = headerMenuItem({
      label: "Week",
      accessibilityLabel: "Week",
      accessibilityHint: "Calendar view: Week",
      identifier: "calendar-view",
      tintColor: "#000",
      onPressAction,
      actions: [
        {
          id: "section-view",
          title: "",
          displayInline: true,
          subactions: [
            { id: "day", title: "Day", image: "calendar", state: "off" },
            { id: "week", title: "Week", state: "on" },
            { id: "gone", title: "Gone", attributes: { hidden: true } },
          ],
        },
        {
          id: "refresh",
          title: "Refresh",
          attributes: { disabled: true, destructive: true },
        },
        { title: "Untitled id" },
      ],
    })

    expect(item).toEqual({
      type: "menu",
      label: "Week",
      accessibilityLabel: "Week",
      accessibilityHint: "Calendar view: Week",
      identifier: "calendar-view",
      tintColor: "#000",
      menu: {
        multiselectable: true,
        items: [
          {
            type: "submenu",
            label: "",
            inline: true,
            multiselectable: true,
            items: [
              {
                type: "action",
                label: "Day",
                icon: { type: "sfSymbol", name: "calendar" },
                state: "off",
                disabled: false,
                destructive: false,
                onPress: expect.any(Function),
              },
              {
                type: "action",
                label: "Week",
                state: "on",
                disabled: false,
                destructive: false,
                onPress: expect.any(Function),
              },
            ],
          },
          {
            type: "action",
            label: "Refresh",
            disabled: true,
            destructive: true,
            onPress: expect.any(Function),
          },
          {
            type: "action",
            label: "Untitled id",
            disabled: false,
            destructive: false,
            onPress: expect.any(Function),
          },
        ],
      },
    })

    const [views, refresh, untitled] = item.menu.items
    if (views?.type !== "submenu") throw new Error("expected the view section")
    for (const action of [...views.items, refresh, untitled]) {
      if (action?.type === "action") action.onPress()
    }
    expect(onPressAction.mock.calls).toEqual([
      ["day"],
      ["week"],
      ["refresh"],
      ["Untitled id"],
    ])
  })
})
