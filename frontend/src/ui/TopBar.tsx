// The bar across the top of the main area on every page (R2, spec 4.7): the search at the left.

import { SearchAll } from './SearchAll';

export function TopBar() {
  return (
    <header className="top-bar">
      <SearchAll />
    </header>
  );
}
