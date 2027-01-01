import { Link } from 'react-router-dom';
import { SeoHead } from '../components/SeoHead';

export function NotFoundPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-20 text-center sm:px-6">
      <SeoHead
        title="Page Not Found | AURIVON"
        description="The page you are looking for could not be found on AURIVON."
        canonicalPath="/404"
        noindex
      />
      <p className="text-xs font-semibold tracking-widest text-[#B38738] uppercase">404</p>
      <h1 className="font-display mt-2 text-3xl font-semibold text-[#252525] sm:text-4xl">
        Page Not Found
      </h1>
      <p className="mt-3 text-sm text-neutral-600">
        The jewellery piece or page you requested may have moved or is no longer available.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          to="/"
          className="rounded-full bg-[#722631] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#581C25]"
        >
          Go to Homepage
        </Link>
        <Link
          to="/products"
          className="rounded-full border border-[#B38738] px-6 py-2.5 text-sm font-medium text-[#252525] hover:bg-white"
        >
          Browse Jewellery
        </Link>
      </div>
    </main>
  );
}
