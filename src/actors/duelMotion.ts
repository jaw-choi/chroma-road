import { Object3D, Quaternion, Vector3, MathUtils } from "three";
import type { Frame } from "../game/duel";
const xAxis = new Vector3(1, 0, 0);
const tau = Math.PI * 2;
const { clamp, lerp } = MathUtils;
const ease = (x: number) => x * x * (3 - 2 * x);
const attack =
  /^(sword_[abc]|swing_basic|witch_cast_[ab]|witch_holy_blaze|witch_dark_punisher|swordsman_holy_blaze)$/;

// Run and strike poses are a pure function of the recorded frame. The mixer
// skips unchanged tracks, so restore its base pose before every sample/seek.
export class DuelMotion {
  private hips: Object3D;
  private spine: Object3D;
  private legs: { thigh: Object3D; shin: Object3D; foot: Object3D }[];
  private original: {
    bone: Object3D;
    position: Vector3;
    rotation: Quaternion;
  }[] = [];
  private saved = false;
  constructor(root: Object3D) {
    const bones = root.getObjectsByProperty("isBone", true);
    const get = (suffix: string) => bones.find((b) => b.name.endsWith(suffix))!;
    this.hips = get("Hips");
    this.spine = get("Spine");
    this.legs = ["Left", "Right"].map((side) => ({
      thigh: get(side + "UpLeg"),
      shin: get(side + "Leg"),
      foot: get(side + "Foot"),
    }));
    for (const bone of [
      this.hips,
      this.spine,
      ...this.legs.flatMap((l) => [l.thigh, l.shin, l.foot]),
    ]) {
      if (bone)
        this.original.push({
          bone,
          position: new Vector3(),
          rotation: new Quaternion(),
        });
    }
  }
  apply(f: Frame, sample: (name: string, t: number) => void) {
    if (this.saved)
      for (const b of this.original) {
        b.bone.position.copy(b.position);
        b.bone.quaternion.copy(b.rotation);
      }
    this.saved = false;
    const running = f.pose === "run" || f.pose === "witch_run";
    const striking = attack.test(f.pose);
    const cycle = f.stride ?? 0;
    const impact = f.impactTime ?? 1;
    const u = clamp(f.phase / impact, 0, 1),
      recovery = clamp(f.recovery ?? 0, 0, 1);
    // Anticipate, accelerate through contact, then spend the remaining lock
    // on one follow-through. Never loop back to a second wind-up.
    const strikeTime =
      f.phase <= impact
        ? impact * (u * 0.62 + u * u * u * 0.38)
        : impact +
          (f.pose === "witch_cast_a"
            ? 0.41
            : f.pose === "witch_cast_b"
              ? 0.55
              : f.pose === "sword_c"
                ? 0.97
                : f.move === "launch"
                  ? 0.34 // hold the blade overhead while the target rises
                  : f.pose === "swing_basic"
                    ? 0.5
                    : 0.76) *
            (1 - (1 - recovery) ** 1.6);
    if (running && !f.travelDir)
      sample(f.pose === "run" ? "idle" : "witch_idle_stand", 0);
    else if (running) sample("run", ((cycle + 0.32) % 1) * (f.sprint ? 1 : 0.7));
    else sample(f.pose, striking ? strikeTime : f.phase);
    if (!this.hips || !this.spine || (!running && !striking)) return;
    for (const b of this.original) {
      b.position.copy(b.bone.position);
      b.rotation.copy(b.bone.quaternion);
    }
    this.saved = true;
    const moving = !!f.travelDir && !f.y;
    if (striking) {
      const heavy =
        f.pose === "sword_c" ||
        f.pose.endsWith("blaze") ||
        f.pose.endsWith("punisher");
      const load = Math.sin(u * Math.PI);
      const drive = ease(clamp((u - 0.54) / 0.46, 0, 1)) * (1 - ease(recovery));
      const cast = f.pose.startsWith("witch");
      this.hips.position.z =
        (cast ? 0.075 : heavy ? 0.19 : 0.145) * drive - 0.065 * load;
      this.hips.position.y -= load * (heavy ? 0.07 : 0.038);
      this.spine.rotateX((cast ? -0.075 : 0.105) * drive - 0.055 * load);
    }
    if (!moving) return;
    const dash = f.dash,
      sprint = !!f.sprint,
      stride = dash || sprint ? 3.64 : 2.32,
      dir = f.travelDir!;
    const lift = 0.5 - 0.5 * Math.cos((cycle - 0.08) * tau * 2);
    this.hips.position.y =
      (dash ? 0.515 : sprint ? 0.55 : 0.583) + lift * (dash ? 0.075 : sprint ? 0.1 : 0.084);
    this.hips.position.z *= 0.38;
    this.spine.rotateX(dash ? 0.42 : sprint ? 0.34 : running ? 0.21 : 0.075);
    // Two-link sagittal IK. The contact foot travels backwards in local
    // space by exactly the character's world travel during stance.
    this.legs.forEach(({ thigh, shin, foot }, i) => {
      const p = (cycle + i * 0.5) % 1;
      const stance = 0.18;
      const s = clamp((p - stance) / (1 - stance), 0, 1);
      const reach = (stance * stride) / 2;
      let z = reach - stride * p,
        y = 0.061;
      if (p > stance) {
        const swing = clamp((s - 0.18) / 0.65, 0, 1);
        z = lerp(-reach, reach, ease(swing)) - 0.153 * Math.sin(tau * s);
        y += Math.sin(s * Math.PI) ** 2 * (0.2 + 0.105 * Math.sin(tau * s));
      }
      const socket = thigh.position
        .clone()
        .applyQuaternion(this.hips.quaternion)
        .add(this.hips.position);
      const forward = z - socket.z,
        drop = socket.y - y;
      const a = shin.position.length(),
        b = foot.position.length();
      const length = clamp(
        Math.hypot(forward, drop),
        Math.abs(a - b) + 0.001,
        a + b - 0.001,
      );
      const pitch =
        -Math.atan2(forward, drop) -
        Math.acos(
          clamp((a * a + length * length - b * b) / (2 * a * length), -1, 1),
        );
      const bend = Math.acos(
        clamp((length * length - a * a - b * b) / (2 * a * b), -1, 1),
      );
      thigh.quaternion
        .copy(this.hips.quaternion)
        .invert()
        .multiply(new Quaternion().setFromAxisAngle(xAxis, pitch));
      shin.quaternion.setFromAxisAngle(xAxis, bend);
      foot.quaternion.setFromAxisAngle(
        xAxis,
        -pitch - bend + dir * 0.55 * Math.sin(Math.PI * s) ** 2,
      );
    });
  }
}
