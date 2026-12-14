export const cards = [{
  stem: "study-v3", title: "Gratis övningsfrågor och studiehjälp", subtitle: "Öva inför provet",
}];
export const scene = {
  name: "Medborgarskap", size: 69, mark: "public/favicon.svg", markWidth: 52,
  paper: "#f0ede3", offset: 36, blend: "multiply",
  markings: [["Hur många län har Sverige?", 46], ["21", 93]],
  action: "The answer is written in graphite and checked in red on a practice card.",
};

function draw(frame, start, duration) {
  const phase = Math.max(0, Math.min(1, (frame - start) / duration));
  // Leave the point immediately and ease off towards the end of each stroke.
  return phase * (1.45 - 0.45 * phase);
}

// The pen follows the centreline. A separate outline gives the downstrokes
// more pressure and keeps the pencil points tapered when the marks are complete.
function stroke(id, route, outline, amount, colour) {
  if (amount <= 0) return "";
  return `<mask id="${id}" maskUnits="userSpaceOnUse" x="85" y="115" width="300" height="150">
    <path d="${route}" stroke="white" fill="none" stroke-width="24" stroke-linecap="butt"
      stroke-linejoin="round" pathLength="1" stroke-dasharray="${amount} 1"/>
  </mask>
  <path fill="${colour}" d="${outline}" mask="url(#${id})"/>`;
}

export function frameAt(frame) {
  // Cut to the blank answer in one frame. A drawn "2" has a hook like a
  // question mark, so keep its downstroke continuous through the baseline.
  const opening = frame < 20;
  const two = opening ? 1 : draw(frame, 36, 20);
  const one = opening ? 1 : draw(frame, 60, 12);
  const check = opening ? 1 : draw(frame, 81, 19);
  const lit = check === 1;
  return {
    lit, label: lit ? "RÄTT SVAR" : "DITT SVAR",
    ink: `<g transform="matrix(.996 .1 -.11 .995 663 235)">
      <text x="219" y="71" font-size="46" font-weight="600" font-stretch="90%" text-anchor="middle" fill="#34312c">
        Hur många län<tspan x="219" dy="49">har Sverige?</tspan>
      </text>
      <filter id="paper" filterUnits="userSpaceOnUse" x="88" y="120" width="300" height="140">
        <feTurbulence type="fractalNoise" baseFrequency=".67" numOctaves="3" seed="41" result="tooth"/>
        <feDisplacementMap in="SourceGraphic" in2="tooth" scale="2.4" xChannelSelector="R" yChannelSelector="G" result="marks"/>
        <feColorMatrix in="tooth" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .5 .6 .45 0 .18"/>
        <feComposite in="marks" operator="in"/>
      </filter>
      <g filter="url(#paper)">
        ${stroke("two", "M105 189C116 144 168 146 160 178Q157 198 105 239Q125 236 176 238",
          "M105 185C107 148 157 136 165 166C171 189 144 211 116 234Q135 231 170 234Q177 241 166 242Q125 239 108 245Q94 248 102 236C131 208 162 185 155 167C149 153 118 160 111 184Q108 189 105 185Z", two, "#272728")}
        ${stroke("one", "M185 185L217 154Q211 196 214 245",
          "M188 179L213 152Q224 147 222 160Q215 206 220 238Q216 248 209 241Q205 210 211 168L193 184Q187 184 188 179Z", one, "#282727")}
        ${stroke("tick", "M253 201Q276 211 290 237C307 200 335 157 371 129",
          "M256 207Q255 197 265 200Q280 210 289 223C307 192 329 156 363 133Q374 130 365 141Q324 183 298 237Q293 249 285 239Q269 218 256 207Z", check, "#a32d15")}
      </g>
    </g>`,
  };
}
