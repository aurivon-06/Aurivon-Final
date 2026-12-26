import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="mt-16 border-t border-[#B38738]/20 bg-white">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
        <div>
          <p className="font-display text-2xl font-bold tracking-wider text-[#722631]">AURIVON</p>
          <p className="mt-1 text-xs font-medium tracking-wider text-[#B38738] uppercase">
            Local Jewellery. Delivered Today.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-neutral-600">
            Curated artificial, oxidised, gold-plated, festive and bridal jewellery from trusted neighbourhood shops.
          </p>
        </div>

        <div>
          <h3 className="text-xs font-semibold tracking-wider text-[#252525] uppercase">Shop</h3>
          <ul className="mt-3 space-y-2 text-sm text-neutral-600">
            <li><Link to="/products" className="hover:text-[#722631]">All Jewellery</Link></li>
            <li><Link to="/categories/earrings" className="hover:text-[#722631]">Earrings</Link></li>
            <li><Link to="/categories/oxidised-jewellery" className="hover:text-[#722631]">Oxidised Jewellery</Link></li>
            <li><Link to="/categories/bridal-jewellery" className="hover:text-[#722631]">Bridal Jewellery</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-semibold tracking-wider text-[#252525] uppercase">Customer Care</h3>
          <ul className="mt-3 space-y-2 text-sm text-neutral-600">
            <li><Link to="/wishlist" className="hover:text-[#722631]">My Wishlist</Link></li>
            <li><Link to="/orders" className="hover:text-[#722631]">Orders & Returns</Link></li>
            <li><Link to="/account" className="hover:text-[#722631]">My Account</Link></li>
            <li className="text-xs text-neutral-500">
              3-hour change-of-mind return window from confirmed delivery. Statutory remedies for defective or damaged items apply separately.
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-xs font-semibold tracking-wider text-[#252525] uppercase">Portals</h3>
          <ul className="mt-3 space-y-2 text-sm text-neutral-600">
            <li><Link to="/jeweller/login" className="hover:text-[#722631]">Jeweller Portal</Link></li>
            <li><Link to="/jeweller/register" className="hover:text-[#722631]">Sell on AURIVON</Link></li>
            <li><Link to="/admin/login" className="hover:text-[#722631]">Admin Panel</Link></li>
          </ul>
        </div>
      </div>

      <div className="border-t border-neutral-100 bg-[#FAF8F5] px-4 py-4 text-center text-xs text-neutral-500">
        © {new Date().getFullYear()} AURIVON Marketplace. All purchases and payments are securely processed through AURIVON.
      </div>
    </footer>
  );
}
