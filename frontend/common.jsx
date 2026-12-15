import React from 'react';
import { initials } from '../public/ui.js';
import { Icon } from './template.jsx';

// Komponen tampilan bersama. Tombol aksi memakai data-action agar dialog dan validasi server tetap satu jalur.
export function Badge({ tone = 'neutral', children }) {
  return <span className={'badge ' + tone}><i />{children}</span>;
}

export function ActionButton({ action, label, icon, variant = 'outline', data = {}, ...props }) {
  const attributes = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined && value !== null).map(([key, value]) => ['data-' + key, value]));
  return <button className={'button ' + variant} type="button" data-action={action} {...attributes} {...props}>{icon && <Icon name={icon} />}{label}</button>;
}

export function LinkButton({ href, label, icon = 'chevron', variant = 'text' }) {
  return <a className={'button ' + variant} href={'#' + href}>{label}{icon && <Icon name={icon} />}</a>;
}

export function Heading({ title, description, children }) {
  return <div className="page-heading">
    <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {children && <div className="heading-actions">{children}</div>}
  </div>;
}

export function Panel({ title, subtitle, action, children, className = '' }) {
  return <section className={'panel ' + className}>
    <div className="panel-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>
    {children}
  </section>;
}

export function Empty({ children, icon = 'list' }) {
  return <div className="empty"><Icon name={icon} /><p>{children}</p></div>;
}

export function Patient({ name, rm, href, meta }) {
  const content = <><span className="avatar small">{initials(name ?? '')}</span><span><strong>{name}</strong><small>{[rm, meta].filter(Boolean).join(' · ')}</small></span></>;
  return href ? <a className="patient-link" href={'#' + href}>{content}</a> : <span className="patient-link">{content}</span>;
}

export function Details({ items }) {
  return <dl className="details">{items.filter(Boolean).map(([term, value]) =>
    <div key={term}><dt>{term}</dt><dd>{value || '—'}</dd></div>)}</dl>;
}

export function DataTable({ label, headers, rows, empty = 'Belum ada data untuk ditampilkan.', className = '' }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return <div className={'table-wrap ' + className} role="region" aria-label={label} tabIndex={0}>
    <table><thead><tr>{headers.map(header => <th scope="col" key={header}>{header}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={row.key ?? index} className={row.className}>
        {row.cells.map((cell, column) => <td key={column} data-label={headers[column]}>{cell}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

export function Tabs({ label, tabs, active }) {
  return <nav className="tabs" aria-label={label}>{tabs.map(([href, name, count]) =>
    <a key={href} href={'#' + href} aria-current={href === active ? 'page' : undefined}>{name}{count !== undefined && <span className="tab-count">{count}</span>}</a>)}</nav>;
}
