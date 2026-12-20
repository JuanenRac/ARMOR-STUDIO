/**
 * The hover hints of the whole console, in seven languages (the eighth, Portuguese, is in ptCatalogue.ts), keyed by the key of the label they explain (see hoverHints.ts).
 * Copyright (C) 2026 JuanenRac (Electro Hobby 3D) <electrohobby3d@gmail.com>
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import { hintsA, type Hint } from "./hintsA";
import { hintsB } from "./hintsB";
import { hintsC } from "./hintsC";
import { hintsD } from "./hintsD";
import { hintsE } from "./hintsE";

export type { Hint };
export const hintCatalogue: Record<string, Hint> = { ...hintsA, ...hintsB, ...hintsC, ...hintsD, ...hintsE };
