const SCALES = [1, 0.75, 0.5];

// 降畫質快一些，升畫質要有一段穩定期，避免長按時反覆跳解析度。
export class RasterResolution {
  #tier = 0;
  #slow = 0;
  #fast = 0;

  get scale(){ return SCALES[this.#tier]; }

  reset(){
    this.#tier = this.#slow = this.#fast = 0;
  }

  observe(interval){
    if (!Number.isFinite(interval) || interval <= 0) return;
    this.#slow = interval > 27 ? this.#slow + 1 : 0;
    this.#fast = interval < 19 ? this.#fast + 1 : 0;
    if (this.#slow >= 8 && this.#tier < SCALES.length - 1){
      this.#tier++;
      this.#slow = this.#fast = 0;
    }else if (this.#fast >= 90 && this.#tier > 0){
      this.#tier--;
      this.#slow = this.#fast = 0;
    }
  }
}
