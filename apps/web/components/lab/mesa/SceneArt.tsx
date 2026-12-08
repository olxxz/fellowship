import { seededRandom } from "@fellowship/ui";
import { memo } from "react";
import styles from "./lab.module.sass";

// Cenas sem mapa (teatro da mente): ilustrações desenhadas em camadas, com movimento lento (nuvens passando,
// fogo tremendo, camadas que deslizam devagar). Sem imagem de fora: tudo em SVG.

const rand = seededRandom("lab-cenas");
const STARS = Array.from({ length: 90 }, () => ({ x: rand() * 1600, y: rand() * 420, r: 0.6 + rand() * 1.6, o: 0.3 + rand() * 0.6 }));
const PINES = Array.from({ length: 26 }, (_, i) => ({ x: i * 66 - 40 + rand() * 30, h: 220 + rand() * 180, w: 70 + rand() * 40 }));

function pine(x: number, base: number, h: number, w: number) {
  const tiers = 4;
  let d = "";
  for (let i = 0; i < tiers; i++) {
    const top = base - h + (i * h) / (tiers + 1);
    const bottom = top + h / 2.2;
    const half = (w / 2) * ((i + 1.4) / (tiers + 0.4));
    d += `M${x} ${top}L${x + half} ${bottom}L${x - half} ${bottom}Z`;
  }
  return d + `M${x - 5} ${base - 30}h10v30h-10Z`;
}

export const SceneArt = memo(function SceneArt({ art }: { art: "estrada" | "acampamento" }) {
  return (
    <svg className={styles.art} viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {art === "estrada" ? <Road /> : <Camp />}
    </svg>
  );
});

function Road() {
  return (
    <g>
      <defs>
        <linearGradient id="road-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1b2433" />
          <stop offset=".6" stopColor="#3b4656" />
          <stop offset="1" stopColor="#59626c" />
        </linearGradient>
        <radialGradient id="road-moon">
          <stop offset="0" stopColor="#e9eef5" stopOpacity=".55" />
          <stop offset="1" stopColor="#e9eef5" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="road-window">
          <stop offset="0" stopColor="#ffcf7a" />
          <stop offset="1" stopColor="#ffcf7a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#road-sky)" />
      <circle cx="1180" cy="170" r="190" fill="url(#road-moon)" />
      <circle cx="1180" cy="170" r="46" fill="#d9e0ea" opacity=".5" />
      <g className={styles.drift} fill="#2a3341" opacity=".75">
        <ellipse cx="300" cy="160" rx="320" ry="50" />
        <ellipse cx="1100" cy="220" rx="380" ry="46" />
        <ellipse cx="1900" cy="140" rx="340" ry="56" />
        <ellipse cx="-500" cy="200" rx="360" ry="50" />
      </g>
      <path d="M0 560 L180 430 L330 500 L520 360 L700 470 L860 390 L1040 480 L1220 380 L1420 470 L1600 410 V900 H0Z" fill="#46505c" />
      <g className={styles.driftSlow}>
        <path d="M-100 620 C200 540 420 600 640 560 C860 520 1100 590 1700 540 V900 H-100Z" fill="#323a43" />
        <path d="M1010 470 L1030 330 L1050 470Z M1018 330 h24 v-30 l-12 -18 l-12 18Z" fill="#232a31" />
        <rect x="1012" y="350" width="36" height="130" fill="#232a31" />
        <circle cx="1030" cy="392" r="26" fill="url(#road-window)" className={styles.flicker} />
        <rect x="1025" y="385" width="10" height="14" fill="#ffcf7a" />
      </g>
      <path d="M-50 740 C300 660 600 700 820 650 C1040 600 1300 640 1650 600 V900 H-50Z" fill="#262c33" />
      <path d="M760 900 C780 820 860 760 940 700 C990 664 1010 620 1030 560 L1046 560 C1036 620 1018 680 980 720 C910 790 880 840 900 900Z" fill="#6c6a62" opacity=".7" />
      <g fill="#14181d">
        {PINES.slice(5, 8).map((p, i) => (
          <path key={`l${i}`} d={pine(60 + i * 90, 900, p.h + 160, p.w + 50)} />
        ))}
        {PINES.slice(0, 5).map((p, i) => (
          <path key={i} d={pine(1300 + i * 70, 900, p.h + 120, p.w + 40)} />
        ))}
      </g>
    </g>
  );
}

function Camp() {
  return (
    <g>
      <defs>
        <linearGradient id="camp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#070a14" />
          <stop offset="1" stopColor="#1a1f2e" />
        </linearGradient>
        <radialGradient id="camp-glow" cx="50%" cy="80%" r="55%">
          <stop offset="0" stopColor="#ff9b42" stopOpacity=".55" />
          <stop offset=".5" stopColor="#ff7a2e" stopOpacity=".18" />
          <stop offset="1" stopColor="#ff7a2e" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="camp-flame" cx="50%" cy="85%" r="60%">
          <stop offset="0" stopColor="#fff2b0" />
          <stop offset=".45" stopColor="#ffb347" />
          <stop offset="1" stopColor="#e2532d" />
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#camp-sky)" />
      <g fill="#dfe6f5">
        {STARS.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.r} opacity={s.o} className={i % 7 === 0 ? styles.twinkle : undefined} />
        ))}
      </g>
      <g fill="#0d1119" className={styles.driftSlow}>
        {PINES.map((p, i) => (
          <path key={i} d={pine(p.x, 640, p.h, p.w)} />
        ))}
      </g>
      <path d="M0 640 C400 610 1200 610 1600 640 V900 H0Z" fill="#11141b" />
      <rect width="1600" height="900" fill="url(#camp-glow)" className={styles.flicker} />
      <g>
        <path d="M300 700 L420 560 L540 700Z" fill="#3a3326" />
        <path d="M420 560 L470 700 L420 700Z" fill="#2a251c" />
        <path d="M1120 690 L1230 570 L1340 690Z" fill="#33302a" />
        <path d="M1230 570 L1270 690 L1230 690Z" fill="#26231e" />
      </g>
      <g fill="#0b0d12">
        <path d="M640 760 C630 700 650 660 680 650 C700 640 716 616 704 596 C722 600 730 624 722 646 C750 660 760 700 752 760Z" />
        <path d="M930 760 C924 712 940 676 966 664 C960 640 974 620 996 622 C1012 626 1016 650 1004 664 C1030 680 1040 716 1034 760Z" />
        <path d="M780 790 C776 750 790 724 812 716 C806 696 818 682 836 684 C850 688 852 706 842 716 C866 728 876 756 872 790Z" />
      </g>
      <g>
        <path d="M760 800 L860 770 M770 772 L866 800" stroke="#4a3220" strokeWidth="16" strokeLinecap="round" />
        <path className={styles.flame} d="M812 780 C780 760 784 720 800 700 C802 720 812 724 816 716 C816 690 830 670 846 656 C844 684 862 700 858 726 C872 716 874 702 872 694 C890 716 888 760 852 780Z" fill="url(#camp-flame)" />
      </g>
    </g>
  );
}
