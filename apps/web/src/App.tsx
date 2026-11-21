import { RouterProvider } from "react-router-dom";
import { Toaster } from "@deyloom/react";
import { IntroSequence } from "./cinematic/IntroSequence";
import { router } from "./router";

export function App() {
  return (
    <>
      <RouterProvider router={router} />
      <IntroSequence />
      <Toaster position="bottom-right" closeButton />
    </>
  );
}
