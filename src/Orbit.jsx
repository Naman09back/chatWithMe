import React from "react";
export default function Orbit() {
  return (
    <svg
      className="poster"
      viewBox="0 0 560 210"
      role="img"
      aria-label="Orbit brand exploration with a sculptural violet loop"
    >
      <defs>
        <linearGradient id="sky" x2="1" y2=".5">
          <stop stopColor="#eeecff" />
          <stop offset="1" stopColor="#b6a6ff" />
        </linearGradient>
        <linearGradient id="band" x1=".15" y1="0" x2=".8" y2="1">
          {[
            "#f5eaff",
            "#c7aaff",
            "#7752ff",
            "#4211dc",
            "#230583",
            "#8056ff",
            "#e2daff",
          ].map((color, i) => (
            <stop key={i} offset={i / 6} stopColor={color} />
          ))}
        </linearGradient>
      </defs>
      <rect width="560" height="210" fill="url(#sky)" />
      <g transform="translate(402 108) rotate(-32)">
        {Array.from({ length: 146 }, (_, i) => (
          <ellipse
            key={i}
            rx="130"
            ry="57"
            transform={"rotate(" + (i * 0.81 - 52) + ") translate(45 0)"}
            fill="none"
            stroke="url(#band)"
            strokeWidth="4"
          />
        ))}
      </g>
      <g fill="#201548">
        <text x="28" y="34" fontSize="10" letterSpacing="2">
          BRAND EXPLORATION
        </text>
        <text x="24" y="130" fontWeight="650" fontSize="84" letterSpacing="-6">
          Orbit
        </text>
        <text x="220" y="85" fontSize="18">
          ®
        </text>
        <text x="28" y="186" fontSize="11" letterSpacing="1">
          VISUAL IDENTITY / 01
        </text>
      </g>
    </svg>
  );
}
