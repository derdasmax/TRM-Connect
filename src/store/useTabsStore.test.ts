import { beforeEach, describe, expect, it } from "vitest";
import { useTabsStore } from "./useTabsStore";

function reset() {
  const { tabs } = useTabsStore.getState();
  // Drop every tab but the first, then reset that one's title/status too,
  // so each test starts from a single known-fresh tab.
  for (const tab of tabs.slice(1)) {
    useTabsStore.getState().closeTab(tab.id);
  }
  const onlyId = useTabsStore.getState().tabs[0].id;
  useTabsStore.setState({ tabs: [{ id: onlyId, title: "New Tab", status: "disconnected" }], activeTabId: onlyId });
}

describe("useTabsStore", () => {
  beforeEach(reset);

  it("starts with exactly one tab, active", () => {
    const { tabs, activeTabId } = useTabsStore.getState();
    expect(tabs).toHaveLength(1);
    expect(activeTabId).toBe(tabs[0].id);
  });

  it("addTab appends a fresh tab and makes it active", () => {
    const firstId = useTabsStore.getState().tabs[0].id;
    const newId = useTabsStore.getState().addTab();
    const { tabs, activeTabId } = useTabsStore.getState();
    expect(tabs.map((t) => t.id)).toEqual([firstId, newId]);
    expect(activeTabId).toBe(newId);
    expect(newId).not.toBe(firstId);
  });

  it("never closes the last remaining tab", () => {
    const onlyId = useTabsStore.getState().tabs[0].id;
    useTabsStore.getState().closeTab(onlyId);
    expect(useTabsStore.getState().tabs).toHaveLength(1);
    expect(useTabsStore.getState().tabs[0].id).toBe(onlyId);
  });

  it("closing the active tab activates a sensible neighbor", () => {
    const firstId = useTabsStore.getState().tabs[0].id;
    const secondId = useTabsStore.getState().addTab();
    const thirdId = useTabsStore.getState().addTab();
    // Active is thirdId right now; close it and expect the fallback to the
    // new last tab (secondId), not back to firstId.
    useTabsStore.getState().closeTab(thirdId);
    expect(useTabsStore.getState().activeTabId).toBe(secondId);
    expect(useTabsStore.getState().tabs.map((t) => t.id)).toEqual([firstId, secondId]);
  });

  it("closing a non-active tab leaves the active tab untouched", () => {
    const firstId = useTabsStore.getState().tabs[0].id;
    const secondId = useTabsStore.getState().addTab();
    useTabsStore.getState().setActiveTab(firstId);
    useTabsStore.getState().closeTab(secondId);
    expect(useTabsStore.getState().activeTabId).toBe(firstId);
    expect(useTabsStore.getState().tabs).toHaveLength(1);
  });

  it("setTabTitle/setTabStatus only touch the matching tab", () => {
    const firstId = useTabsStore.getState().tabs[0].id;
    const secondId = useTabsStore.getState().addTab();
    useTabsStore.getState().setTabTitle(firstId, "prod.example.com");
    useTabsStore.getState().setTabStatus(firstId, "connected");
    const tabs = useTabsStore.getState().tabs;
    const first = tabs.find((t) => t.id === firstId)!;
    const second = tabs.find((t) => t.id === secondId)!;
    expect(first.title).toBe("prod.example.com");
    expect(first.status).toBe("connected");
    expect(second.title).toBe("New Tab");
    expect(second.status).toBe("disconnected");
  });
});
