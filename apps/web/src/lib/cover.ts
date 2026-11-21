import type { CoverTone } from "@malsa/shared";

export const COVER_TONE_META: Record<CoverTone, { label: string; hint: string }> = {
  aurora: { label: "极光", hint: "粉紫与冷蓝交叠的默认封面" },
  orchid: { label: "兰花", hint: "偏紫罗兰的柔和封面" },
  rose: { label: "玫瑰", hint: "暖粉色的轻快封面" },
  iris: { label: "鸢尾", hint: "蓝紫渐层的安静封面" },
  mist: { label: "薄雾", hint: "灰紫、低饱和的封面" },
  ember: { label: "余烬", hint: "珊瑚与琥珀的温暖封面" },
  noir: { label: "夜航", hint: "几乎无色的深夜封面" },
};

export const COVER_TONES_LIST = Object.keys(COVER_TONE_META) as CoverTone[];
