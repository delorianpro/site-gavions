"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { createDesktopController, type DesktopOptions } from "@/lib/app-tour/desktop-controller";

/** One desktop owner survives React step renders and owns every transition. */
export function useAppTourDesktopExpansion(options: DesktopOptions) {
  const [owner] = useState(() => {
    let current = options;
    return { controller: createDesktopController(() => current, options.active),
      update: (next: DesktopOptions) => { current = next; } };
  });
  useLayoutEffect(() => { owner.update(options); });
  useEffect(() => owner.controller.connect(), [owner]);
  return owner.controller;
}
