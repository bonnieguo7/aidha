// Draws the stamp images in assets/stamps. The art lives here as SVG and is
// saved as PNGs, so the app needs no native SVG library (and no new build).
//
//   node scripts/render-stamps.mjs          (macOS with Google Chrome)
//
// To add a stamp: draw it below on a 100x100 grid, run this, then add it to
// StampKind, STAMPS and the rules in src/lib/stamps.ts, and to
// src/components/PostmarkedStamp.tsx.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT = fileURLToPath(new URL("../assets/stamps/", import.meta.url));
const SCALE = 5;
const WINDOW = 900;

// f = filled shape (in the stamp's color), l = ink line.
const STAMPS = {
  gym: { label: "GYM", b: "#F4D9DA", f: "#DB8E98", art: `<g transform="rotate(-20 50 50)"><path class="f" d="M23 31h14v42h-14zM71 31h13v42h-13z"/><path class="l" d="M21 29q6-3 12 0q2 20-1 40q-5 3-11 0q-2-20 0-40zM68 29q6-3 12 1q2 19-1 39q-5 3-11 0q-2-20 0-40zM34 45q17-2 33 0M34 53q16 2 33 0M20 38q-6-1-7 2q-2 9 0 19q2 3 7 1M81 38q6-1 7 2q2 10 0 19q-2 3-7 1"/></g>` },
  clean: { label: "CLEAN", b: "#D3E4E8", f: "#8FBAC6", art: `<path class="f" d="M20 54h66q-1 27-18 27H39q-18-1-19-27z"/><path class="l" d="M12 49q38-3 76 0q1 4-1 6q-37 2-74 0q-2-2-1-6zM17 56q1 23 19 24q15 1 29 0q17-2 18-24M32 81q-1 5-5 6M68 81q1 5 5 6M22 48q-3-10 7-11q2-11 13-9q8-7 16 1q11-2 12 8q10 1 7 11M36 39q3-4 7-1M55 40q4-3 7 1"/><circle class="l" cx="77" cy="22" r="4"/><circle class="l" cx="24" cy="24" r="2.5"/>` },
  laundry: { label: "LAUNDRY", b: "#E3DAF0", f: "#B49FD6", art: `<circle class="f" cx="53" cy="59" r="19"/><path class="l" d="M22 15q28-2 56 0q3 1 3 5q1 32 0 62q-1 4-4 4q-27 2-54 0q-4-1-4-4q-2-31 0-63q1-4 3-4zM20 32q30-2 61 0"/><circle class="l" cx="50" cy="58" r="19"/><path class="l" d="M32 60q6-6 12-1t12 0t12-2M61 23h10M29 23h.1M37 23h.1"/>` },
  errand: { label: "ERRAND", b: "#DEE8D2", f: "#9DBB88", art: `<path class="f" d="M25 41h56l4 46H24z"/><path class="l" d="M21 38q29-2 58 0q3 23 4 46q-33 3-66 0q1-24 4-46zM35 48q-2-32 14-33q18 0 16 33"/><path class="l" d="M50 74C36 64 41 53 47 57Q49 58 50 60Q52 56 55 57C61 58 61 66 50 74Z"/>` },
  email: { label: "EMAIL", b: "#F1DCC2", f: "#FFF8EA", art: `<path class="f" d="M20 32l66-2 1 42-66 2z"/><path class="l" d="M15 28q35-3 69-2q2 21 1 42q-35 3-69 2q-2-20-1-42zM16 29q17 15 33 26q18-12 35-28M17 69q10-9 20-20M84 67q-9-10-20-20"/><path fill="#A34C59" stroke="#4A3B36" stroke-width="2" d="M50 70C36 60 41 48 47 52Q49 53 50 56Q52 51 56 52C63 54 61 62 50 70Z"/>` },
  call: { label: "CALL", b: "#F6D9CF", f: "#E09A85", art: `<path class="f" d="M34 16h38v72H34z"/><path class="l" d="M34 12q17-2 33 0q4 1 4 5q1 32 0 64q-1 4-4 4q-17 2-34 0q-4-1-4-5q-1-32 0-64q1-4 5-4zM30 23q20-1 40 0M30 73q20 1 40 0M47 79h6M80 34q5 6 0 13M86 28q9 12 0 25M20 34q-5 6 0 13M14 28q-9 12 0 25"/><path class="l" d="M50 57C39 49 43 40 48 43Q50 44 50 46Q52 42 55 43C61 45 59 51 50 57Z"/>` },
  study: { label: "STUDY", b: "#D6E0F0", f: "#94AFD8", art: `<path class="f" d="M53 32q16-9 35-5v48q-18-3-35 5z"/><path class="l" d="M50 30q-16-10-37-6v49q20-3 37 6q17-9 37-6V24q-21-4-37 6zM50 31v47M21 36q11-1 20 4M21 47q11-1 20 4M21 58q11-1 20 4M59 40q9-5 20-4M59 51q9-5 20-4M59 62q9-5 20-4"/>` },
  health: { label: "HEALTH", b: "#F4D9DA", f: "#E4A1A4", art: `<path class="f" d="M53 86C13 59 17 29 37 27Q49 27 53 39Q58 26 71 28C93 33 90 62 53 86Z"/><path class="l" d="M50 82C10 56 14 26 34 24Q46 24 50 36Q55 23 68 25C90 30 87 58 50 82Z"/><path class="l" d="M22 52h15l6-13l10 26l7-13h17"/>` },
  cook: { label: "COOK", b: "#F3E3B5", f: "#E2B957", art: `<path class="f" d="M24 49h58q1 34-13 35H37q-14-2-13-35z"/><path class="l" d="M19 45q31-2 62 0q2 34-13 36q-18 2-36 0q-15-2-13-36zM19 52q-9-2-9 4t10 5M81 52q9-2 9 4t-10 5M36 35q-5-6 0-11t0-11M50 35q-5-6 0-11t0-11M64 35q-5-6 0-11t0-11"/>` },
  money: { label: "MONEY", b: "#DCE9DC", f: "#8DB596", art: `<path class="f" d="M18 38h70v40H18z"/><path class="l" d="M14 34q36-2 71 0q2 20 0 40q-35 3-71 0q-2-20 0-40zM15 45q9 0 10-10M85 45q-10 0-11-10M15 63q9 0 10 11M85 63q-10 0-11 11M24 26q28-2 54 0"/><circle class="l" cx="50" cy="54" r="12"/><path class="l" d="M54 49q-8-3-8 1q0 3 4 4t4 4q-1 4-8 1M50 45v18"/>` },
  selfcare: { label: "SELF-CARE", b: "#F2D8E6", f: "#D794B8", art: `<path class="f" d="M35 42h35v45H35z"/><path class="l" d="M33 38q17-2 34 0q3 1 3 5q1 20 0 38q-1 3-4 4q-16 2-32 0q-4-1-4-4q-1-20 0-39q0-3 3-4zM42 37v-10h16v10M50 27v-9M50 18q-10-3-18 2v4M31 53q19-1 38 0M31 72q19 1 38 0M80 24l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM18 52l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>` },
  social: { label: "FRIENDS", b: "#FBE0C8", f: "#EDA878", art: `<path class="f" d="M22 58h64v28H22z"/><path class="l" d="M18 54q32-2 64 0q2 14 0 28q-32 3-64 0q-2-14 0-28zM18 63q5 7 11 0q5 7 11 0q5 7 10 0q5 7 11 0q5 7 10 0q5 7 11-1M27 53q-1-9 0-16q23-2 46 0q1 8 0 16M36 36v-12M50 36v-12M64 36v-12M36 18q3-4 0-8q-3 4 0 8M50 18q3-4 0-8q-3 4 0 8M64 18q3-4 0-8q-3 4 0 8M10 83q40 5 80 0"/>` },
  general: { label: "DONE", b: "#F3E3B5", f: "#E7BE5F", art: `<path class="f" d="M54 17l10 23 25 3-19 16 6 25-22-13-22 13 6-25-19-16 25-3z"/><path class="l" d="M50 13l10 23q12 0 25 3q-9 7-19 16l6 25q-11-6-22-13q-11 8-22 13l6-25q-9-7-19-16q12-3 25-3zM40 49q2-4 5 0M56 49q2-4 5 0M44 57q6 6 12 0"/>` },
  left: { label: "I LEFT!", b: "#DEE8D2", f: "#9DBB88", art: `<path class="f" d="M25 37q12 4 20-5q8-3 11 4q8 14 23 17q10 3 9 14H24z"/><path class="l" d="M21 33q11 5 21-4q7-4 11 3q8 15 23 18q11 3 10 14q-33 2-65 1q-2-16 0-32zM20 66q-2 7 2 8q31 2 62 0q4-3 2-9M56 37l-8 5M61 43l-8 5M67 47l-7 5M29 45q3 9 14 8M14 40h-6M14 50h-8M14 60h-5"/>` },
};

const stampSvg = ({ label, b, f, art }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 116" width="${100 * SCALE}" height="${116 * SCALE}">
<defs><mask id="holes" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="116"><rect x="6" y="6" width="88" height="104" fill="#fff"/><rect x="6" y="6" width="88" height="104" fill="none" stroke="#000" stroke-width="5" stroke-linecap="round" stroke-dasharray="0 8"/></mask></defs>
<g style="filter:drop-shadow(0 .8px .9px rgba(74,40,30,.4))"><rect width="100" height="116" fill="#FFFEFB" mask="url(#holes)"/></g>
<rect x="14" y="14" width="72" height="76" fill="${b}"/><rect x="17" y="17" width="66" height="70" fill="none" stroke="#4A3B36" stroke-width=".8"/>
<svg x="20" y="22" width="60" height="60" viewBox="0 0 100 100" style="--f:${f}">${art}</svg>
<text x="50" y="101.500" text-anchor="middle">${label}</text></svg>`;

// Only the ink, in black: the app tints it and writes the date over it.
const postmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="28 2 88 50" width="${88 * SCALE}" height="${50 * SCALE}" style="--ink:#000">
<defs><filter id="rough" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".09" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.4" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".35" numOctaves="2" seed="9"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -9 5.8" result="m"/><feComposite in="d" in2="m" operator="in"/></filter></defs>
<g filter="url(#rough)"><circle class="l" cx="91" cy="27" r="22" style="stroke-width:2"/><circle class="l" cx="91" cy="27" r="18.500" style="stroke-width:.8"/><path class="l" style="stroke-width:1.600" d="M66 18q-6-4-12 0t-12 0t-12 0M65 26q-6-4-12 0t-12 0t-12 0M66 34q-6-4-12 0t-12 0t-12 0"/></g></svg>`;

const page = (svg) => `<style>html,body{margin:0;height:100%}body{display:grid;place-items:center}
.l{fill:none;stroke:var(--ink,#4A3B36);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}.f{fill:var(--f)}
text{font:700 8.500px Menlo,monospace;letter-spacing:.6px;fill:#4A3B36}</style>${svg}`;

const work = mkdtempSync(join(tmpdir(), "stamps-"));
try {
  const jobs = [
    ...Object.entries(STAMPS).map(([name, stamp]) => [name, stampSvg(stamp), 100, 116]),
    ["postmark", postmarkSvg, 88, 50],
  ];
  for (const [name, svg, w, h] of jobs) {
    const html = join(work, `${name}.html`);
    const png = join(OUT, `${name}.png`);
    writeFileSync(html, page(svg));
    execFileSync(
      CHROME,
      ["--headless", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", "--default-background-color=00000000", `--user-data-dir=${join(work, "profile")}`, `--window-size=${WINDOW},${WINDOW}`, `--screenshot=${png}`, `file://${html}`],
      { stdio: "ignore", timeout: 30_000 }
    );
    // Chrome won't make very small windows, so trim to the drawing afterwards.
    execFileSync("sips", ["-c", String(h * SCALE), String(w * SCALE), png], { stdio: "ignore" });
    console.log(name);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
