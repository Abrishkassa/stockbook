"use client";

import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_PAGE_SIZE,
  MOBILE_PAGE_SIZE,
  TABLE_ROW_HEIGHT,
  pageSizeForHeight,
} from "@/lib/pagination";

const DESKTOP_QUERY = "(min-width: 80rem)";

/** True at the xl breakpoint, matching the Tailwind density tokens. */
export function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(DESKTOP_QUERY);
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return desktop;
}

/**
 * Measures the space between the table wrapper and the bottom of the window.
 * ResizeObserver follows browser-window changes; the table itself never scrolls.
 * The 96px reserve covers the 34px table header, the pager and the page padding.
 */
export function usePageSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const desktop = useIsDesktop();
  const [desktopPageSize, setDesktopPageSize] =
    useState(DEFAULT_PAGE_SIZE);

  useEffect(() => {
    if (!desktop) return;

    const element = ref.current;
    if (!element) return;
    const wrapper = element;

    function measure() {
      const top = wrapper.getBoundingClientRect().top;
      const available = window.innerHeight - top - 96;
      setDesktopPageSize(pageSizeForHeight(available, TABLE_ROW_HEIGHT));
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.documentElement);
    window.addEventListener("resize", measure);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [desktop]);

  return {
    ref,
    pageSize: desktop ? desktopPageSize : MOBILE_PAGE_SIZE,
  };
}
