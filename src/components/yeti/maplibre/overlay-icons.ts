// The icons of the overlays of Yeti: SVG, as the OpenLayers layers drew them
import { svgDataUrl } from './icon-images';

// a disc of the colour with the first letter of the layer: nivoses (N), romma (R), flowcapt (F)
export const letterIcon = (letter: string, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="-10 -10 20 20">
      <circle r="9" fill="${color}" stroke="white" stroke-width="1.5" />
      <text y="4" text-anchor="middle" font-family="sans-serif" font-size="10px" font-weight="bold" fill="white">${letter}</text>
    </svg>`;

// the glider of the FFVL
export const ffvlIcon = () => `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">
    <defs>
      <linearGradient id="g1">
        <stop offset="0" stop-color="#f00"/>
        <stop offset=".25" stop-color="#f00"/>
        <stop offset=".25" stop-color="#fff"/>
        <stop offset=".38" stop-color="#fff"/>
        <stop offset=".38" stop-color="#f00"/>
        <stop offset=".62" stop-color="#f00"/>
        <stop offset=".62" stop-color="#fff"/>
        <stop offset=".74" stop-color="#fff"/>
        <stop offset=".74" stop-color="#f00"/>
        <stop offset="1" stop-color="#f00"/>
      </linearGradient>
    </defs>
    <path d="m2 8q0-0.8 0.4-1.5 0.4-0.7 1.1-1.1 0.7-0.4 1.5-0.4 0.8 0 1.5 0.4l16.5 3.8q0.7 0.4 1.1 1.1 0.4 0.7 0.4 1.5c0 0.5-0.1 3.1-0.4 3.5q-0.4 0.7-1.1 1.1l-16.5 3.8q-0.7 0.4-1.5 0.4-0.8 0-1.5-0.4-0.7-0.4-1.1-1.1-0.4-0.7-0.4-1.5z" stroke="black" stroke-width="1.25" fill="url(#g1)"/>
    </svg>`;

// the warning triangle of Data-Avalanche, in the colour of the age of the avalanche
export const dataAvalancheIcon = (
  color: string
) => `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">
    <path d="M10.402 4.742a3 3 0 0 1 5.196 0l7.804 13.516a3 3 0 0 1-2.598 4.5H5.196a3 3 0 0 1-2.598-4.5z" stroke="black" stroke-width="1.25" fill="${color}" />
    <path d="m11,7.5h4l-1,9l-2,0"/>
    <circle cx="13" cy="19" r="1.5"></circle>
    </svg>`;

// in the sheets: the graphs of a nivose beacon and of the history of an FFVL beacon
export const nivoseGraph =
  svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 37" width="50" height="37">
  <path d="m2 2h34v2h-34z" fill-opacity="0.5" />
  <path d="m2 14l4-7 3 5 3-3 4 5 7-8 2 4 2-3 3 6 1-2 2 3 2-4 6 3 6-7 1 3v6h-46z" fill="#fe8f00" />
  <path d="m2 17l4 4 3-3 2 2 3-4 3 4 2-2 6 6-23-0zm37 23l3-3 2 3z" fill="#fe0000" />
  <path d="m48 23l-1 1-3 2-3-3h-2l-4 3-5-1-4-1-3-1z" fill="#0000fe" />
  <path d="m2 33l7-1 9 1h6l2-1 3-3 4-1 4 1 5 1 3-2 3 2v5h-46z" fill="#03c776" />
</svg>`);
export const ffvlHistoryGraph =
  svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 37" width="50" height="37">
  <path d="m2 2h2v33h-2z" fill-opacity="0.5" />
  <path d="m6 33l3-2 3-6 5 2 3 5 3-3 6-3 6 2 3 3 4 1h6" fill="none" stroke="hsl(153deg, 68%, 60%)" stroke-width="2" />
  <path d="m6 25l3-3 2-8 2-2 2 7 4 3 2-5 6-2 1 6 3-1 2-4 7 8 8 1" fill="none" stroke="hsl(210deg, 85%, 65%)" stroke-width="2" />
  <path d="m7 16l2-9 2-4 7 3 3 4h6l5-2 7 6 9 3" fill="none" stroke="hsl(330deg, 82%, 70%)" stroke-width="2" />
</svg>`);
