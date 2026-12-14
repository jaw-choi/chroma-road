import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// 결과물은 dist/index.html 한 파일. file:// 더블클릭으로 실행돼야 하므로 모든 리소스를 인라인한다.
export default defineConfig({
  base: "./",
  plugins: [viteSingleFile()],
  build: { target: "es2022" },
});
