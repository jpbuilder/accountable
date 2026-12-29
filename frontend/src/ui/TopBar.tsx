// The bar across the top of the main area on every page (R2, spec 4.7): the search at the left
// and the user menu at the right.

import { SearchAll } from './SearchAll';
import { UserMenu } from './UserMenu';

export function TopBar() {
  return (
    <header className="top-bar">
      <SearchAll />
      <UserMenu />
    </header>
  );
}
