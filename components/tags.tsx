/** How many deliveries at the rider's lowest price are left this month. */
export function Tags({ left, of = 3 }: { left: number; of?: number }) {
  return (
    <div className="tags" role="img" aria-label={`${left} of ${of} left this month`}>
      {Array.from({ length: of }, (_, i) => (
        <svg key={i} viewBox="0 0 28 28" className={i < left ? 'left' : ''}><path fillRule="evenodd" d="M15 3h10v10L13 25 3 15zM20.5 9.700a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400z" /></svg>
      ))}
    </div>
  );
}
