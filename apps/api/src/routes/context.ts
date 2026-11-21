import type { Config } from "../config.js";
import type { Store } from "../store.js";

export interface RouteContext {
  config: Config;
  store: Store;
}
