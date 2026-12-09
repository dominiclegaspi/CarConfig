// Small pixel-art car used for the brand mark and the question progress road.
export function PixelCar({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 10" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="6" y="1" width="7" height="1" fill="#ffb07a" />
      <rect x="5" y="2" width="9" height="2" fill="#ff8a3d" />
      <rect x="6" y="2" width="3" height="1" fill="#15101c" />
      <rect x="10" y="2" width="3" height="1" fill="#15101c" />
      <rect x="1" y="4" width="18" height="3" fill="#ff8a3d" />
      <rect x="18" y="4" width="1" height="1" fill="#ffe0a3" />
      <rect x="1" y="5" width="1" height="1" fill="#ff5d4d" />
      <rect x="3" y="6" width="4" height="3" fill="#0d0a12" />
      <rect x="13" y="6" width="4" height="3" fill="#0d0a12" />
      <rect x="4" y="7" width="2" height="1" fill="#f6ead8" />
      <rect x="14" y="7" width="2" height="1" fill="#f6ead8" />
    </svg>
  );
}
