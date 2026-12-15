import React from 'react';
import parse, { attributesToProps, domToReact } from 'html-react-parser';
import { icon } from '../public/ui.js';

// Convert existing presentation helpers to React elements. Application state and
// form behaviour belong to React, including controls in these fragments.
export function Template({ html, groups, values, slots }) {
  const config = {
    replace(node) {
      const attrs = node.attribs;
      if (!attrs) return;
      if (slots && Object.hasOwn(slots, attrs.id)) return <React.Fragment>{slots[attrs.id]}</React.Fragment>;
      if (groups && attrs['data-group'] && !groups[attrs['data-group']]) return <></>;
      if (node.name === 'input' && Object.hasOwn(attrs, 'value')) {
        const { value, ...props } = attributesToProps(attrs, 'input');
        return <input {...props} defaultValue={attrs.value} />;
      }
      if (node.name === 'select') {
        const children = node.children.filter(child => child.name === 'option');
        const initial = children.find(child => Object.hasOwn(child.attribs, 'selected')) ?? children[0];
        const fallback = initial?.attribs.value ?? '';
        const value = values?.[attrs.name ?? attrs.id];
        return <select {...attributesToProps(attrs, 'select')} {...(value === undefined ? { defaultValue: fallback } : { value, onChange: () => {} })}>
          {children.map(option => <option key={option.attribs.value} value={option.attribs.value} disabled={Object.hasOwn(option.attribs, 'disabled')}>
            {domToReact(option.children, config)}
          </option>)}
        </select>;
      }
      if (node.name === 'textarea') {
        return <textarea {...attributesToProps(attrs, 'textarea')} defaultValue={node.children.map(child => child.data ?? '').join('')} />;
      }
    },
  };
  return parse(html, config);
}

export function Icon({ name }) {
  return <Template html={icon(name)} />;
}
