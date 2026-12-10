const FALLBACK_ASPECT_RATIO = 4 / 3

// The catalogue pins each image's intrinsic size, so the frame reserves the
// final height before the bytes arrive: the page never jumps when it loads.
export const exportGuideAspectRatio = (size: {
  width: number
  height: number
}): number =>
  size.width > 0 && size.height > 0
    ? size.width / size.height
    : FALLBACK_ASPECT_RATIO
