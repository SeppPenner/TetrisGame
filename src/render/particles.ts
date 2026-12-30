import * as THREE from 'three';

interface Shard {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  axis: THREE.Vector3;
  colour: THREE.Color;
  size: number;
  age: number;
  life: number;
  spin: number;
}

/** Fixed-size pool for faceted fragments, with one draw call for the whole field. */
export class Shards {
  readonly mesh: THREE.InstancedMesh;
  private readonly pool: Shard[];
  private readonly matrix = new THREE.Matrix4();
  private readonly rotation = new THREE.Quaternion();
  private readonly scale = new THREE.Vector3();
  private readonly colour = new THREE.Color();
  private next = 0;

  constructor(capacity: number) {
    this.pool = Array.from({ length: capacity }, () => ({
      position: new THREE.Vector3(),
      velocity: new THREE.Vector3(),
      axis: new THREE.Vector3(),
      colour: new THREE.Color(),
      size: 0,
      age: 0,
      life: 0,
      spin: 0,
    }));
    this.mesh = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(1),
      new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.27, envMapIntensity: 0.8 }),
      capacity,
    );
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
  }

  emit(x: number, y: number, colour: THREE.Color, power: number, kick: number): void {
    const shard = this.pool[this.next]!;
    this.next = (this.next + 1) % this.pool.length;
    shard.position.set(x, y, 0.33 + Math.random() * 0.23);
    shard.colour.copy(colour);
    shard.velocity.set(kick + (Math.random() - 0.5) * 7 * power, (Math.random() * 7 + 0.7) * power, Math.random() * 4);
    shard.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    shard.size = (0.055 + Math.random() * 0.16) * Math.sqrt(power);
    shard.age = 0;
    shard.life = 0.24 + Math.random() * 0.48 * power;
    shard.spin = (Math.random() - 0.5) * 24;
  }

  update(dt: number): void {
    let count = 0;
    const drag = Math.exp(-2.2 * dt);
    for (const shard of this.pool) {
      if (shard.age >= shard.life) {
        continue;
      }
      shard.age += dt;
      const progress = shard.age / shard.life;
      if (progress >= 1) {
        continue;
      }
      shard.velocity.multiplyScalar(drag);
      shard.velocity.y -= 16 * dt;
      shard.position.addScaledVector(shard.velocity, dt);
      this.rotation.setFromAxisAngle(shard.axis, shard.spin * shard.age);
      const size = shard.size * (1 - progress ** 2);
      this.scale.set(size, size * 0.72, size * 0.44);
      this.matrix.compose(shard.position, this.rotation, this.scale);
      this.mesh.setMatrixAt(count, this.matrix);
      this.colour.copy(shard.colour).multiplyScalar(1.7 - 0.75 * progress);
      this.mesh.setColorAt(count++, this.colour);
    }
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    if (this.mesh.visible) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) {
        this.mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}
