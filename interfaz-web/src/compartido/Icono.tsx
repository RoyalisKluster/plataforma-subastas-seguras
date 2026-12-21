import type { SVGProps } from 'react';

type NombreIcono = 'catalogo' | 'subastas' | 'billetera' | 'autopuja' | 'antifraude' | 'notaria' | 'auditoria' | 'flecha' | 'salir' | 'buscar' | 'reloj';

interface PropsIcono extends SVGProps<SVGSVGElement> {
  nombre: NombreIcono;
}

export function Icono({ nombre, ...props }: PropsIcono) {
  const atributos = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    ...props
  };

  const trazos: Record<NombreIcono, JSX.Element> = {
    catalogo: <><rect x="3.5" y="3.5" width="7" height="7" rx="1" /><rect x="13.5" y="3.5" width="7" height="7" rx="1" /><rect x="3.5" y="13.5" width="7" height="7" rx="1" /><rect x="13.5" y="13.5" width="7" height="7" rx="1" /></>,
    subastas: <><path d="m14 4 6 6" /><path d="m12.5 5.5 6 6" /><path d="m4 20 9.5-9.5" /><path d="m3 21 5-1 2-2-4-4-2 2-1 5Z" /><path d="m14 4 3-3 6 6-3 3" /></>,
    billetera: <><rect x="3" y="5" width="18" height="15" rx="2" /><path d="M3 9h18" /><path d="M16 14h2" /><path d="M6 5V3h12v2" /></>,
    autopuja: <><path d="M20 7v5h-5" /><path d="M4 17v-5h5" /><path d="M5.6 9a7 7 0 0 1 11.6-2L20 12" /><path d="M18.4 15a7 7 0 0 1-11.6 2L4 12" /></>,
    antifraude: <><path d="M12 3 20 6v5c0 5-3.4 8.3-8 10-4.6-1.7-8-5-8-10V6l8-3Z" /><path d="M12 8v4" /><path d="M12 16h.01" /></>,
    notaria: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h5" /><path d="M9 13h6" /><path d="M9 17h6" /></>,
    auditoria: <><path d="M12 3 20 6v5c0 5-3.4 8.3-8 10-4.6-1.7-8-5-8-10V6l8-3Z" /><path d="m8.5 12 2.2 2.2 4.8-4.8" /></>,
    flecha: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
    salir: <><path d="M10 17l5-5-5-5" /><path d="M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
    buscar: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></>,
    reloj: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>
  };

  return <svg {...atributos}>{trazos[nombre]}</svg>;
}
