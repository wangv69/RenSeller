export default function ListingImage({ src, alt = '' }: { src: string | null; alt?: string }) {
  return src ? <img src={src} alt={alt} /> : <span className="listing-image-empty">No photo</span>
}
