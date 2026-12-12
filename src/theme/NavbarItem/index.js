import React from 'react';
import NavbarItem from '@theme-original/NavbarItem';
import FontPicker from '@site/src/components/FontPicker';
import ThemePicker from '@site/src/components/ThemePicker';
import SectionLink from '@site/src/components/SectionLink';

const SECTION_BY_TO = {
  '/whiteboard': 'whiteboard',
  '/private': 'private',
  '/editor': 'editor',
};

export default function NavbarItemWrapper(props) {
  if (props.type === 'custom-fontPicker') {
    return <FontPicker {...props} />;
  }
  if (props.type === 'custom-themePicker') {
    return <ThemePicker {...props} />;
  }
  if (props.type === 'custom-sectionLink') {
    return (
      <SectionLink
        className="navbar__item navbar__link"
        section={props.section}
        to={props.to}>
        {props.label}
      </SectionLink>
    );
  }
  return <NavbarItem {...props} />;
}
