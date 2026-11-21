const TICKS = Array.from({ length: 72 }, (_, index) => index);

/**
 * The intro's line-art schematic: an orbital observation ring around the house
 * glyph. Pure SVG so it can draw itself without canvas or extra dependencies.
 */
export function BootSchematic() {
  return (
    <svg
      className="cine-schematic"
      viewBox="0 0 640 640"
      fill="none"
      aria-hidden="true"
    >
      <g className="cine-schematic__frame">
        <circle className="cine-schematic__ring cine-schematic__ring--outer" cx="320" cy="320" r="252" />
        <circle className="cine-schematic__ring cine-schematic__ring--mid" cx="320" cy="320" r="196" />
        <circle className="cine-schematic__ring cine-schematic__ring--inner" cx="320" cy="320" r="128" />
        <circle className="cine-schematic__orbit" cx="320" cy="320" r="228" />
      </g>

      <g className="cine-schematic__ticks">
        {TICKS.map((index) => {
          const major = index % 6 === 0;
          return (
            <line
              key={index}
              x1="320"
              y1={major ? 46 : 54}
              x2="320"
              y2={major ? 72 : 64}
              transform={`rotate(${index * 5} 320 320)`}
              strokeWidth={major ? 1.4 : 1}
            />
          );
        })}
      </g>

      <g className="cine-schematic__cross">
        <line x1="320" y1="96" x2="320" y2="152" />
        <line x1="320" y1="488" x2="320" y2="544" />
        <line x1="96" y1="320" x2="152" y2="320" />
        <line x1="488" y1="320" x2="544" y2="320" />
      </g>

      <g className="cine-schematic__orbit-dot">
        <circle cx="320" cy="92" r="4.5" />
        <circle className="cine-schematic__orbit-glow" cx="320" cy="92" r="11" />
      </g>

      <g className="cine-schematic__glyph">
        <path
          className="cine-schematic__house"
          pathLength={1}
          d="M258 352 320 294l62 58v66h-40v-36a7 7 0 0 0-7-7h-30a7 7 0 0 0-7 7v36h-40z"
        />
        <path className="cine-schematic__house-echo" d="M258 352 320 294l62 58" />
      </g>

      <g className="cine-schematic__readouts">
        <text x="96" y="332">LAT 31.2304</text>
        <text x="96" y="354">LON 121.4737</text>
        <text x="452" y="332">SCN 001</text>
        <text x="452" y="354">F 2.8</text>
        <text x="96" y="286">AURORA DECK</text>
        <text x="452" y="286">NEST / ONLINE</text>
      </g>

      <g className="cine-schematic__brackets">
        <path d="M70 132v-44h44" />
        <path d="M570 132v-44h-44" />
        <path d="M70 508v44h44" />
        <path d="M570 508v44h-44" />
      </g>
    </svg>
  );
}
