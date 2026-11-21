import { useNavigation } from "react-router-dom";

/** Thin signal bar shown while a lazy route module or loader is pending. */
export function NavigationProgress() {
  const navigation = useNavigation();
  const active = navigation.state !== "idle";
  return (
    <div className={`navigation-progress${active ? " is-active" : ""}`} aria-hidden="true">
      <span className="navigation-progress__fill" />
    </div>
  );
}
