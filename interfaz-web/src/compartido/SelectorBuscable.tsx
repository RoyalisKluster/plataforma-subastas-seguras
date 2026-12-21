import { KeyboardEvent, useId, useRef, useState } from 'react';

export interface OpcionSelector {
  valor: string;
  titulo: string;
  detalle?: string;
}

interface SelectorBuscableProps {
  etiqueta: string;
  nombre: string;
  valor: string;
  opciones: OpcionSelector[];
  onChange: (valor: string) => void;
  placeholder: string;
  mensajeVacio: string;
  className?: string;
  deshabilitado?: boolean;
}

export function SelectorBuscable({
  etiqueta,
  nombre,
  valor,
  opciones,
  onChange,
  placeholder,
  mensajeVacio,
  className = '',
  deshabilitado = false
}: SelectorBuscableProps) {
  const id = useId();
  const contenedor = useRef<HTMLDivElement>(null);
  const [abierto, establecerAbierto] = useState(false);
  const [busqueda, establecerBusqueda] = useState('');
  const seleccionada = opciones.find((opcion) => opcion.valor === valor);
  const coincidencias = opciones.filter((opcion) =>
    `${opcion.titulo} ${opcion.valor} ${opcion.detalle ?? ''}`
      .toLocaleLowerCase()
      .includes(busqueda.trim().toLocaleLowerCase())
  );

  function manejarTeclado(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.key === 'Escape') {
      establecerAbierto(false);
      establecerBusqueda('');
    } else if (evento.key === 'Enter' && abierto && coincidencias.length > 0) {
      evento.preventDefault();
      onChange(coincidencias[0].valor);
      establecerAbierto(false);
      establecerBusqueda('');
    } else if (evento.key === 'ArrowDown') {
      establecerAbierto(true);
    }
  }

  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{etiqueta}</label>
      <div
        className="selector-buscable"
        ref={contenedor}
        onBlur={(evento) => {
          if (!contenedor.current?.contains(evento.relatedTarget as Node | null)) {
            establecerAbierto(false);
            establecerBusqueda('');
          }
        }}
      >
        <input
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={abierto}
          aria-controls={`${id}-opciones`}
          aria-required="true"
          autoComplete="off"
          disabled={deshabilitado}
          placeholder={placeholder}
          value={abierto ? busqueda : seleccionada?.titulo ?? ''}
          onFocus={() => {
            establecerBusqueda('');
            establecerAbierto(true);
          }}
          onChange={(evento) => {
            establecerBusqueda(evento.target.value);
            establecerAbierto(true);
            onChange('');
          }}
          onKeyDown={manejarTeclado}
        />
        {abierto && !deshabilitado && (
          <div className="selector-opciones" id={`${id}-opciones`} role="listbox">
            {coincidencias.length === 0 ? (
              <div className="selector-sin-resultados">
                {opciones.length === 0 ? mensajeVacio : 'No se encontraron coincidencias.'}
              </div>
            ) : coincidencias.map((opcion) => (
              <button
                className="selector-opcion"
                key={opcion.valor}
                type="button"
                role="option"
                aria-selected={opcion.valor === valor}
                onMouseDown={(evento) => evento.preventDefault()}
                onClick={() => {
                  onChange(opcion.valor);
                  establecerAbierto(false);
                  establecerBusqueda('');
                }}
              >
                <strong>{opcion.titulo}</strong>
                {opcion.detalle && <span>{opcion.detalle}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <input type="hidden" name={nombre} value={valor} />
    </div>
  );
}
