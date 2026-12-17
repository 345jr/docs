import React from 'react';
import NavbarItem from '@theme-original/NavbarItem';
import FontPicker from '@site/src/components/FontPicker';
import ThemePicker from '@site/src/components/ThemePicker';
import SectionLink from '@site/src/components/SectionLink';

export default function NavbarItemWrapper(props) {
  const {mobile = false, onClick, type} = props;
  if (type === 'custom-fontPicker') {
    return <FontPicker mobile={mobile} />;
  }
  if (type === 'custom-themePicker') {
    return <ThemePicker mobile={mobile} onClick={onClick} />;
  }
  if (type === 'custom-sectionLink') {
    const link = (
      <SectionLink
        className={mobile ? 'menu__link' : 'navbar__item navbar__link'}
        activeClassName={mobile ? 'menu__link--active' : 'navbar__link--active'}
        section={props.section}
        to={props.to}
        onClick={mobile ? onClick : undefined}>
        {props.label}
      </SectionLink>
    );
    return mobile ? <li className="menu__list-item">{link}</li> : link;
  }
  return <NavbarItem {...props} />;
}
