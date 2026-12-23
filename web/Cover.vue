<script setup>
import { illustrations } from "./covers.js";
defineProps(["kind"]);
</script>
<template>
  <img v-if="illustrations[kind]" class="photo" :src="illustrations[kind]" alt="" />
  <svg v-else
    viewBox="0 0 380 214"
    stroke="#252229"
    stroke-linejoin="round"
    stroke-linecap="round"
    stroke-width="2.7"
    fill="none"
  >
    <g v-if="kind === 'mountain'">
      <path fill="#9cd8ff" stroke="none" d="M0 0h380v214H0z" />
      <circle cx="262" cy="69" r="34" fill="#ffdf61" />
      <path d="M260 24v-9m30 21 7-8m8 37h10m-23 36 8 8M227 35l-7-8" />
      <use href="#cloud" transform="translate(23 90) scale(.9)" />
      <use href="#cloud" transform="translate(314 119) scale(.74)" />
      <path
        fill="#7295e8"
        d="M-5 192L83 105L110 125L173 51L241 127L271 103L400 210V230H-5Z"
      />
      <path fill="#fffdf2" d="M121 112l52-61 52 58-32-10-12 17-23-20-13 16Z" />
      <path fill="#88d59a" d="M-8 133Q99 112 261 227H-8Z" />
      <path fill="#badf75" d="M392 135Q274 114 70 224H392Z" />
      <path
        fill="#fff3c9"
        d="M236 153Q315 156 258 180T292 224H183Q169 203 231 178T236 153Z"
      />
      <path d="M127 47q10-2 13 6 2-12 12-12M94 29q8 0 10 6 3-7 11-8" />
      <use
        v-for="(i, j) in [28, 88, 128, 323, 356]"
        :key="i"
        href="#daisy"
        :transform="
          'translate(' + i + ' ' + [159, 182, 170, 190, 158][j] + ') scale(.22)'
        "
        stroke-width="7"
      />
    </g>
    <g v-else-if="kind === 'code'">
      <path fill="#c8bcff" stroke="none" d="M0 0h380v214H0z" />
      <g transform="rotate(-7 190 110)" stroke-width="4">
        <rect x="100" y="32" width="185" height="134" rx="14" fill="#8275d6" />
        <rect x="91" y="32" width="185" height="131" rx="12" fill="#fff6dc" />
        <rect x="108" y="48" width="151" height="95" rx="8" fill="#373044" />
        <path
          d="M131 67h38m14 0h14m-64 39h22m-22 16h73"
          stroke="#ff97ac"
          stroke-width="7"
        />
        <path
          d="M149 86h44m14 0h19m-57 20h16"
          stroke="#79e5c7"
          stroke-width="7"
        />
        <path d="M91 163h194l17 25q3 10-7 10H76q-9 0-5-10Z" fill="#fff6dc" />
        <path d="M106 178h151" stroke-dasharray="8 8" />
      </g>
      <path d="M46 80 21 100l25 17m276-19 24 18-24 16" stroke-width="6" />
      <use href="#star" transform="translate(68 46)" />
      <use href="#star" transform="translate(326 51) scale(1.3)" />
      <use href="#star" transform="translate(43 163) scale(.7)" />
    </g>
    <g v-else>
      <path fill="#ffb6c7" stroke="none" d="M0 0h380v214H0z" />
      <path
        d="M0 0h380v214H0z"
        stroke="#ffced9"
        stroke-width="760"
        stroke-dasharray="0 10000"
      />
      <path
        d="M194 225q4-71-8-112M189 215q-23-53-88-78m101 76q20-57 92-116"
        stroke-width="6"
      />
      <path
        fill="#8bd399"
        d="M199 215q35-78 109-59-16 52-109 59M182 213q-17-58-94-40 32 45 94 40Z"
      />
      <use
        href="#daisy"
        transform="translate(83 111) rotate(-15) scale(.96)"
        fill="white"
      />
      <use href="#daisy" transform="translate(295 89) rotate(15) scale(.97)" />
      <use
        href="#daisy"
        transform="translate(178 90) rotate(9) scale(1.53)"
        stroke-width="2.3"
      />
      <path d="M168 81v5m19-5v5m-20 9q9 14 20 0" stroke-width="4" />
      <use href="#star" transform="translate(52 35) scale(.75)" />
      <use href="#star" transform="translate(349 134) scale(.75)" />
      <path d="M242 36l8-15m3 24 12-8M40 155l-14 9" />
    </g>
  </svg>
</template>
