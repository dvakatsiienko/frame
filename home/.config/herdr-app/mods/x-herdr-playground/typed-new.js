// herdr's types say a nested view and three parts are made with `new X()`; at run time, as its own guide shows, it is `X.new()` (0.1.21)
import { AccordionHeader, AvatarImage, CalendarState } from 'gpui-base';

/** @typedef {import('gpui-kit').NativeElement} NativeElement */

const made =
  /** @type {{
   *   accordionHeader: { new: (trigger: NativeElement) => NativeElement },
   *   avatarImage: { new: (path: string) => NativeElement },
   *   calendar: { new: () => import('gpui-base').CalendarStateHandle },
   * }} */ (
    /** @type {unknown} */ ({
      accordionHeader: AccordionHeader,
      avatarImage:     AvatarImage,
      calendar:        CalendarState,
    })
  );

/** @param {NativeElement} trigger */
export const accordionHeader = (trigger) => made.accordionHeader.new(trigger);
/** @param {string} path */
export const avatarImage = (path) => made.avatarImage.new(path);
export const calendarState = () => made.calendar.new();
/** @param {import('gpui-kit').Context} cx @param {import('gpui-kit').ViewClass} Class @param {import('gpui-shell').Props} props */
export const nestedView = (cx, Class, props) =>
  /** @type {{ new: (c: import('gpui-kit').ViewClass, p: import('gpui-shell').Props) => import('gpui-kit').Entity }} */ (
    /** @type {unknown} */ (cx)
  ).new(Class, props);
