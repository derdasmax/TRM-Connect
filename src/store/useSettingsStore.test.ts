import { describe, expect, it } from "vitest";
import { migrateSettings, useSettingsStore } from "./useSettingsStore";

describe("migrateSettings", () => {
  it("moves an untouched v1 'violet' default forward to the new Windows Blue default", () => {
    const migrated = migrateSettings({ accentColor: "violet" });
    expect(migrated.accentColor).toBe("blue");
  });

  it("leaves a deliberately-chosen accent color alone", () => {
    const migrated = migrateSettings({ accentColor: "emerald" });
    expect(migrated.accentColor).toBe("emerald");
  });

  it("seeds every Quick Access field for a pre-v3 install that never had them", () => {
    const migrated = migrateSettings({ accentColor: "blue" });
    expect(migrated.quickAccessPins.length).toBeGreaterThan(0);
    expect(migrated.quickAccessVisible).toBe(true);
    expect(migrated.quickAccessPosition).toBe("top");
    expect(migrated.quickAccessShowLabels).toBe(true);
    expect(migrated.quickAccessSidebarWidth).toBe(220);
    expect(migrated.quickAccessSidebarCollapsed).toBe(false);
  });

  it("never overwrites Quick Access settings/pins the user already has", () => {
    const customPins = [{ id: "x", type: "folder" as const, path: "/srv/www", name: "www", iconKey: "folder" as const }];
    const migrated = migrateSettings({
      accentColor: "blue",
      quickAccessPins: customPins,
      quickAccessVisible: false,
      quickAccessPosition: "sidebar",
      quickAccessShowLabels: false,
      quickAccessSidebarWidth: 280,
      quickAccessSidebarCollapsed: true,
    });
    expect(migrated.quickAccessPins).toBe(customPins);
    expect(migrated.quickAccessVisible).toBe(false);
    expect(migrated.quickAccessPosition).toBe("sidebar");
    expect(migrated.quickAccessShowLabels).toBe(false);
    expect(migrated.quickAccessSidebarWidth).toBe(280);
    expect(migrated.quickAccessSidebarCollapsed).toBe(true);
  });

  it("defaults a pre-v5 install's language to 'system'", () => {
    const migrated = migrateSettings({ accentColor: "blue" });
    expect(migrated.language).toBe("system");
  });

  it("leaves a deliberately-chosen language alone", () => {
    const migrated = migrateSettings({ accentColor: "blue", language: "de" });
    expect(migrated.language).toBe("de");
  });

  it("defaults a pre-v6 install's skipped version and update channel", () => {
    const migrated = migrateSettings({ accentColor: "blue" });
    expect(migrated.skippedUpdateVersion).toBeNull();
    expect(migrated.updateChannel).toBe("stable");
  });

  it("defaults a pre-v7 install's parallel-transfer count to 3", () => {
    const migrated = migrateSettings({ accentColor: "blue" });
    expect(migrated.maxConcurrentTransfers).toBe(3);
  });

  it("defaults a pre-v11 install's tray fields", () => {
    const migrated = migrateSettings({ accentColor: "blue" });
    expect(migrated.keepRunningInTray).toBe(true);
    expect(migrated.startWithWindows).toBe(false);
    expect(migrated.trayGlobalHotkey).toBe("CommandOrControl+Alt+T");
    expect(migrated.trayFirstUseNoticeShown).toBe(false);
  });

  it("defaults a pre-v9 install's remote-trash fields", () => {
    const migrated = migrateSettings({ accentColor: "blue" });
    expect(migrated.useRemoteTrash).toBe(true);
    expect(migrated.trashRetentionDays).toBe(30);
  });

  it("defaults a pre-v8 install's silent-update scheduling fields", () => {
    const migrated = migrateSettings({ accentColor: "blue" });
    expect(migrated.updateCheckIntervalHours).toBe(4);
    expect(migrated.updateInstallTiming).toBe("whenIdle");
    expect(migrated.nightlyUpdateTime).toBe("03:00");
    expect(migrated.autoRestartAfterUpdate).toBe(true);
    expect(migrated.lastKnownGoodVersion).toBeNull();
    expect(migrated.pendingUpdateVersion).toBeNull();
    expect(migrated.pendingUpdateBootAttempts).toBe(0);
    expect(migrated.badUpdateVersion).toBeNull();
  });

  it("defaults a pre-v12 install's splash-animation field", () => {
    const migrated = migrateSettings({ accentColor: "blue" });
    expect(migrated.splashAnimationEnabled).toBe(true);
  });
});

describe("update rollback detection (registerBootAttempt / confirmBootSuccess)", () => {
  it("marks a version bad only after it fails to confirm success twice in a row", () => {
    const { setPendingUpdateVersion, registerBootAttempt } = useSettingsStore.getState();

    setPendingUpdateVersion("2.0.0");
    expect(registerBootAttempt("2.0.0")).toBe(false); // 1st crash
    expect(useSettingsStore.getState().badUpdateVersion).toBeNull();

    expect(registerBootAttempt("2.0.0")).toBe(true); // 2nd crash in a row
    expect(useSettingsStore.getState().badUpdateVersion).toBe("2.0.0");
    expect(useSettingsStore.getState().pendingUpdateVersion).toBeNull();
  });

  it("clears the pending version and resets the counter once a boot is confirmed", () => {
    const { setPendingUpdateVersion, registerBootAttempt, confirmBootSuccess } = useSettingsStore.getState();

    setPendingUpdateVersion("2.1.0");
    registerBootAttempt("2.1.0");
    confirmBootSuccess("2.1.0");

    const state = useSettingsStore.getState();
    expect(state.lastKnownGoodVersion).toBe("2.1.0");
    expect(state.pendingUpdateVersion).toBeNull();
    expect(state.pendingUpdateBootAttempts).toBe(0);
  });

  it("ignores a boot attempt for a version that isn't the one pending", () => {
    const { setPendingUpdateVersion, registerBootAttempt } = useSettingsStore.getState();

    setPendingUpdateVersion("3.0.0");
    expect(registerBootAttempt("some-other-version")).toBe(false);
    expect(useSettingsStore.getState().pendingUpdateBootAttempts).toBe(0);
  });
});
