import blocksJson from "@pack/Maps/blocks/blocks.json";

interface BlockDef {
  id: number;
  name: string;
  collide: boolean;
}
const BLOCKS = (blocksJson as unknown as { blocks: (BlockDef | null)[] }).blocks;
const COLLIDE = BLOCKS.map((b) => !!b?.collide);

/**
 * 횡스크롤 충돌용 2D 격자. 맵 복셀(index = x + z*W + y*W*D)에서 플레이 줄(z = floor(lane_z)) 한 장만 뽑는다.
 * 세 맵 모두 z 6~8은 가운데 줄과 같고, z 5·9에는 장식물(등불, 나무)이 있어 제외한다.
 */
export class LaneGrid {
  private constructor(
    readonly width: number,
    readonly height: number,
    private solid: Uint8Array,
  ) {}

  /** gzip으로 압축된 복셀(data: URL로 인라인됨)을 브라우저 내장 DecompressionStream으로 푼다. */
  static async load(gzUrl: string, size: [number, number, number], laneZ: number): Promise<LaneGrid> {
    const res = await fetch(gzUrl);
    const raw = new Uint8Array(await new Response(res.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    const [W, H, D] = size;
    if (raw.length !== W * H * D) throw new Error(`복셀 크기 불일치: ${raw.length} != ${W * H * D}`);
    const z = Math.floor(laneZ);
    const solid = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) solid[x + y * W] = COLLIDE[raw[x + z * W + y * W * D]] ? 1 : 0;
    return new LaneGrid(W, H, solid);
  }

  /** 칸 (x, y)가 막혀 있는지. 맵 좌우 밖은 벽, 위·아래 밖은 빈칸(아래로 떨어질 수 있게). */
  isSolid(x: number, y: number): boolean {
    if (x < 0 || x >= this.width) return true;
    if (y < 0 || y >= this.height) return false;
    return this.solid[x + y * this.width] === 1;
  }

  /** 칸 열 x의 가장 높은 막힌 칸 윗면 높이. 막힌 칸이 없으면(구덩이) null */
  groundTop(x: number): number | null {
    if (x < 0 || x >= this.width) return null;
    for (let y = this.height - 1; y >= 0; y--) if (this.solid[x + y * this.width]) return y + 1;
    return null;
  }

  /** 상자 [minX, maxX) × [minY, maxY)가 막힌 칸과 겹치는지 */
  overlaps(minX: number, minY: number, maxX: number, maxY: number): boolean {
    const EPS = 1e-6;
    for (let x = Math.floor(minX); x <= Math.floor(maxX - EPS); x++)
      for (let y = Math.floor(minY); y <= Math.floor(maxY - EPS); y++) if (this.isSolid(x, y)) return true;
    return false;
  }
}
