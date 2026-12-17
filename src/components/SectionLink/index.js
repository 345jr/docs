import React from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';

export default function SectionLink({to, children, onClick, activeClassName, ...props}) {
  const href = useBaseUrl(to);
  const base = href.replace(/\/$/, '');

  const inSection = (pathname) =>
    pathname === base ||
    pathname === `${base}/` ||
    pathname.startsWith(`${base}/`);

  return (
    <Link
      {...props}
      to={href}
      isNavLink
      activeClassName={activeClassName ?? 'navbar__link--active'}
      isActive={(_match, location) => inSection(location.pathname)}
      onClick={(event) => {
        if (typeof window !== 'undefined' && inSection(window.location.pathname)) {
          event.preventDefault();
        }
        onClick?.(event);
      }}>
      {children}
    </Link>
  );
}
