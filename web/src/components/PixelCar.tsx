// Small pixel-art car used for the brand mark and the question progress road.
export function PixelCar({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 10" shapeRendering="crispEdges" aria-hidden="true">
      <rect x="6" y="1" width="7" height="1" fill="#9fdcf5" />
      <rect x="5" y="2" width="9" height="2" fill="#4fd3ff" />
      <rect x="6" y="2" width="3" height="1" fill="#08111f" />
      <rect x="10" y="2" width="3" height="1" fill="#08111f" />
      <rect x="1" y="4" width="18" height="3" fill="#4fd3ff" />
      <rect x="18" y="4" width="1" height="1" fill="#ffd68a" />
      <rect x="1" y="5" width="1" height="1" fill="#ffb36b" />
      <rect x="3" y="6" width="4" height="3" fill="#050a14" />
      <rect x="13" y="6" width="4" height="3" fill="#050a14" />
      <rect x="4" y="7" width="2" height="1" fill="#e8f4ff" />
      <rect x="14" y="7" width="2" height="1" fill="#e8f4ff" />
    </svg>
  );
}
