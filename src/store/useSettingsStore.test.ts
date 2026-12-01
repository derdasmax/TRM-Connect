import { describe, expect, it } from "vitest";
import { migrateSettings } from "./useSettingsStore";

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
});
