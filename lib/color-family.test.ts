import { describe, it, expect } from "vitest";
import { rgbToOklch } from "./color";
import { COLOR_FAMILIES, familyOf, isFamilyKey, CHROMA_COLORFUL } from "./color-family";

// Family classification calibration: typical colors classify correctly
// Values verified against rgbToOklch; boundary tweaks only touch the COLOR_FAMILIES table

function familyOfHex(hex: string): string | null {
  const n = parseInt(hex.replace("#", ""), 16);
  return familyOf(rgbToOklch((n >> 16) & 255, (n >> 8) & 255, n & 255));
}

describe("COLOR_FAMILIES 表", () => {
  it("12 个大类且 key 无重复", () => {
    expect(COLOR_FAMILIES).toHaveLength(12);
    expect(new Set(COLOR_FAMILIES.map((f) => f.key)).size).toBe(12);
  });

  it("isFamilyKey 合法/非法", () => {
    for (const f of COLOR_FAMILIES) expect(isFamilyKey(f.key)).toBe(true);
    expect(isFamilyKey("magenta")).toBe(false);
    expect(isFamilyKey("")).toBe(false);
  });
});

describe("familyOf 彩色大类", () => {
  it("红：正红、深红、砖红", () => {
    expect(familyOfHex("#ff0000")).toBe("red");
    expect(familyOfHex("#8b0000")).toBe("red");
    expect(familyOfHex("#b22222")).toBe("red");
  });

  it("粉：浅粉、hotpink、环绕区间跨 0°", () => {
    expect(familyOfHex("#ffc0cb")).toBe("pink");
    expect(familyOfHex("#ff69b4")).toBe("pink");
  });

  it("棕：标准棕、鞍棕、土棕；高彩度深红不误入棕", () => {
    expect(familyOfHex("#795548")).toBe("brown");
    expect(familyOfHex("#8b4513")).toBe("brown");
    expect(familyOfHex("#a0522d")).toBe("brown");
    // Dark/brick reds have chroma >= 0.135 and stay red even when hue falls in the brown band
    expect(familyOfHex("#8b0000")).toBe("red");
    expect(familyOfHex("#b22222")).toBe("red");
  });

  it("橙：正橙、chocolate（亮橙区）；棕与橙按亮度分档", () => {
    expect(familyOfHex("#ff8000")).toBe("orange");
    expect(familyOfHex("#ffa500")).toBe("orange");
    expect(familyOfHex("#d2691e")).toBe("orange");
  });

  it("黄：纯黄（h≈109.8）必须命中，金黄、芥黄", () => {
    expect(familyOfHex("#ffff00")).toBe("yellow");
    expect(familyOfHex("#ffd700")).toBe("yellow");
    expect(familyOfHex("#c8b710")).toBe("yellow");
  });

  it("绿：正绿、深绿、橄榄黄绿归黄", () => {
    expect(familyOfHex("#00ff00")).toBe("green");
    expect(familyOfHex("#006400")).toBe("green");
    expect(familyOfHex("#808000")).toBe("yellow"); // olive h≈109.8
  });

  it("青：正青、teal", () => {
    expect(familyOfHex("#00ffff")).toBe("cyan");
    expect(familyOfHex("#008080")).toBe("cyan");
  });

  it("蓝：正蓝（h≈264）、navy、天蓝；蓝紫归紫", () => {
    expect(familyOfHex("#0000ff")).toBe("blue");
    expect(familyOfHex("#000080")).toBe("blue");
    expect(familyOfHex("#87ceeb")).toBe("blue");
    expect(familyOfHex("#6633ff")).toBe("purple");
  });

  it("紫：#800080（h≈328）归紫而非粉，lavender、品红归紫", () => {
    expect(familyOfHex("#800080")).toBe("purple");
    expect(familyOfHex("#9370db")).toBe("purple");
    expect(familyOfHex("#ff00ff")).toBe("purple"); // magenta h≈328 shares the purple band
  });
});

describe("familyOf 中性大类", () => {
  it("黑/灰/白按亮度分档", () => {
    expect(familyOfHex("#000000")).toBe("black");
    expect(familyOfHex("#1a1a1a")).toBe("black");
    expect(familyOfHex("#404040")).toBe("gray");
    expect(familyOfHex("#808080")).toBe("gray");
    expect(familyOfHex("#c0c0c0")).toBe("gray");
    expect(familyOfHex("#e8e8e8")).toBe("white");
    expect(familyOfHex("#ffffff")).toBe("white");
  });

  it("极低彩度米色归白（感知接近灰白，接受）", () => {
    // beige c≈0.033 < CHROMA_COLORFUL
    expect(familyOfHex("#f5f5dc")).toBe("white");
  });
});

describe("familyOf 边界一致性", () => {
  it("彩色/中性分界与 CHROMA_COLORFUL 一致", () => {
    // Chroma at the threshold: colors above it count as colorful
    expect(CHROMA_COLORFUL).toBe(0.04);
  });

  it("每个大类都有典型色命中自身", () => {
    const samples: Record<string, string> = {
      brown: "#8b4513",
      red: "#ff0000",
      orange: "#ffa500",
      yellow: "#ffff00",
      green: "#00ff00",
      cyan: "#00ffff",
      blue: "#0000ff",
      purple: "#800080",
      pink: "#ffc0cb",
      black: "#000000",
      gray: "#808080",
      white: "#ffffff",
    };
    for (const f of COLOR_FAMILIES) {
      expect(familyOfHex(samples[f.key])).toBe(f.key);
    }
  });
});
