import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { SceneTransition } from "../../cinematic/SceneTransition";
import { sceneForPath } from "../../cinematic/scenes";
import { SearchPalette } from "../search/SearchPalette";
import { AuroraBackground } from "../ui/AuroraBackground";
import { NavigationProgress } from "./NavigationProgress";
import { ScrollToTop } from "./ScrollToTop";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

export function SiteLayout() {
  const [searchOpen, setSearchOpen] = useState(false);
  const location = useLocation();
  const { scene } = sceneForPath(location.pathname);

  return (
    <div className="site-shell">
      <a className="skip-link" href="#main">
        跳到主要内容
      </a>
      <AuroraBackground />
      <NavigationProgress />
      <SiteHeader onSearch={() => setSearchOpen(true)} />
      <main id="main" className="site-main">
        <div className="page" data-scene={scene.code}>
          <Outlet />
        </div>
      </main>
      <SiteFooter />
      <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} />
      <SceneTransition />
      <ScrollToTop />
    </div>
  );
}
