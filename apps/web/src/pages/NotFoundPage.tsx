import { Button } from "@deyloom/react";
import { CinematicLink } from "../cinematic/CinematicLink";
import { BrandMark } from "../components/ui/BrandMark";
import { usePageMeta } from "../lib/meta";

export default function NotFoundPage() {
  usePageMeta({ title: "404 · 页面不存在" });

  return (
    <div className="not-found">
      <div className="not-found__glyph" aria-hidden>
        <BrandMark size={72} glow />
      </div>
      <span className="not-found__code">404</span>
      <h1 className="not-found__title">这间房还没有点亮</h1>
      <p className="not-found__text">
        你访问的页面可能被搬走了，也可能从来没有存在过。要不要回小窝里坐坐？
      </p>
      <div className="not-found__actions">
        <Button asChild variant="solid" size="lg">
          <CinematicLink to="/">回到首页</CinematicLink>
        </Button>
        <Button asChild variant="outline" size="lg">
          <CinematicLink to="/posts">去读文章</CinematicLink>
        </Button>
      </div>
    </div>
  );
}
