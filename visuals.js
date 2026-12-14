const SCENE_THEMES = {
  "lesson-1": { sky: "#dff7f0", ground: "#b9ebd9", accent: "#1d9179", prop: "school" },
  "lesson-2": { sky: "#e6f2ff", ground: "#cbe2fb", accent: "#2b6cb0", prop: "desk" },
  "lesson-3": { sky: "#fff1e2", ground: "#fde0c2", accent: "#d96b1f", prop: "park" },
  "lesson-4": { sky: "#fff7de", ground: "#f7e3a8", accent: "#c87f0a", prop: "table" },
  "lesson-5": { sky: "#f2ecff", ground: "#dfd2fc", accent: "#6b46c1", prop: "meadow" },
  "lesson-6": { sky: "#ffeaf2", ground: "#fcd3e1", accent: "#c5306c", prop: "rainbow" },
  "l2-lesson-1": { sky: "#e3f0ff", ground: "#c7dffb", accent: "#1e67c5", prop: "clock" },
  "l2-lesson-2": { sky: "#e0f6ff", ground: "#bce8fa", accent: "#1580a8", prop: "weather" },
  "l2-lesson-3": { sky: "#fff0e1", ground: "#fbd8b4", accent: "#d96b1f", prop: "studio" },
  "l2-lesson-4": { sky: "#f1ebff", ground: "#ddd0fc", accent: "#6b46c1", prop: "map" },
  "l2-lesson-5": { sky: "#e3f9ee", ground: "#bfead5", accent: "#218758", prop: "stadium" },
  "l2-lesson-6": { sky: "#ffeaf0", ground: "#fbcdd9", accent: "#c5305a", prop: "heart" }
};

export function getImageCue(item, lesson) {
  if (item && item.imageCue) {
    return item.imageCue;
  }
  if (!item) return "";
  if (item.type === "expression") {
    return `"${item.ko}"라고 말하는 장면을 머릿속에 그림처럼 떠올려 보세요!`;
  }
  return `"${item.ko}"의 모양과 색깔, 느낌을 눈앞에 있는 것처럼 그려 보세요!`;
}

function getPropSvg(prop, accent) {
  switch (prop) {
    case "clock":
      return `
        <circle cx="242" cy="54" r="22" fill="#ffffff" stroke="${accent}" stroke-width="3"/>
        <line x1="242" y1="54" x2="242" y2="41" stroke="${accent}" stroke-width="2.5" stroke-linecap="round"/>
        <line x1="242" y1="54" x2="253" y2="54" stroke="${accent}" stroke-width="2.5" stroke-linecap="round"/>
      `;
    case "weather":
      return `
        <circle cx="52" cy="46" r="16" fill="#ffd15c"/>
        <ellipse cx="238" cy="48" rx="22" ry="12" fill="#ffffff" opacity="0.92"/>
        <ellipse cx="252" cy="52" rx="16" ry="10" fill="#ffffff" opacity="0.92"/>
      `;
    case "rainbow":
      return `
        <path d="M 30 120 A 110 85 0 0 1 250 120" fill="none" stroke="#ff8a8a" stroke-width="6" opacity="0.45"/>
        <path d="M 38 120 A 102 77 0 0 1 242 120" fill="none" stroke="#ffd166" stroke-width="6" opacity="0.45"/>
        <path d="M 46 120 A 94 69 0 0 1 234 120" fill="none" stroke="#6ec6ff" stroke-width="6" opacity="0.45"/>
      `;
    case "map":
      return `
        <rect x="28" y="34" width="44" height="32" rx="6" fill="#ffffff" stroke="${accent}" stroke-width="2" opacity="0.85"/>
        <path d="M 36 56 Q 50 40 64 52" fill="none" stroke="${accent}" stroke-width="2.5" stroke-dasharray="3 3"/>
        <circle cx="64" cy="52" r="3.5" fill="${accent}"/>
      `;
    case "table":
      return `
        <rect x="46" y="122" width="188" height="10" rx="5" fill="#ffffff" opacity="0.85"/>
        <circle cx="52" cy="44" r="14" fill="#ffe89e" opacity="0.8"/>
      `;
    case "studio":
      return `
        <rect x="28" y="34" width="38" height="28" rx="6" fill="#ffffff" stroke="${accent}" stroke-width="2" opacity="0.85"/>
        <path d="M 35 55 L 44 43 L 52 51 L 59 45" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>
      `;
    default:
      return `
        <circle cx="48" cy="44" r="15" fill="#ffffff" opacity="0.72"/>
        <circle cx="240" cy="50" r="11" fill="#ffffff" opacity="0.65"/>
        <circle cx="255" cy="42" r="7" fill="#ffffff" opacity="0.55"/>
      `;
  }
}

export function renderSceneMarkup(item, lesson) {
  const theme = SCENE_THEMES[lesson?.id] || {
    sky: "#edf6f4",
    ground: "#cfece5",
    accent: "#1d9179",
    prop: "school"
  };
  const emoji = item?.emoji || "✨";
  const badgeLabel = item?.type === "expression" ? "장면 표현" : "핵심 단어";

  return `
    <div class="visual-scene" style="--scene-accent: ${theme.accent}">
      <svg class="visual-scene-svg" viewBox="0 0 280 156" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="sceneBg-${item?.id || "card"}" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="${theme.sky}" />
            <stop offset="100%" stop-color="#ffffff" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="280" height="156" rx="18" fill="url(#sceneBg-${item?.id || "card"})" />
        <path d="M 0 118 Q 70 104 140 116 T 280 112 L 280 156 L 0 156 Z" fill="${theme.ground}" opacity="0.85" />
        ${getPropSvg(theme.prop, theme.accent)}
        <circle cx="140" cy="78" r="44" fill="#ffffff" stroke="${theme.accent}" stroke-width="2.5" stroke-opacity="0.28" />
        <circle cx="140" cy="78" r="36" fill="${theme.sky}" opacity="0.55" />
        <text x="140" y="84" text-anchor="middle" dominant-baseline="middle" font-size="48">${emoji}</text>
      </svg>
      <span class="visual-scene-pill">${badgeLabel}</span>
    </div>
  `;
}
