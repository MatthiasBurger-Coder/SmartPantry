import React from 'react';
import { Icon } from './DashboardDemo';

export function ListHeader({ title, description, count, add, query, setQuery, filters, filter, setFilter }) {
  return <>
    <div className="list-heading">
      <div><h2>{title}</h2><span role="status">{description} · {count} Artikel</span></div>
      {add}
    </div>
    <div className="list-tools">
      <input className="sp-input" type="search" aria-label="Artikel suchen" placeholder="Artikel suchen …"
        value={query} onChange={event => setQuery(event.target.value)} />
      {filters.map(([id,label]) => <button key={id} type="button" aria-pressed={filter === id}
        onClick={() => setFilter(id)}>{label}</button>)}
    </div>
  </>;
}

export function ArticleSummary({ name, quantity, unit }) {
  return <summary><Icon name="cart" /> <strong>{name}</strong>
    <span className="quantity-badge">{quantity.toLocaleString('de-DE')} {unit}</span>
  </summary>;
}
