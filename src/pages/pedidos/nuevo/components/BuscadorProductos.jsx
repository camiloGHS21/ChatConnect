import { useEffect, useRef, useState } from 'react';
import ReactSelect from 'react-select';
import { Badge, Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrappers/IconifyIcon';
import { selectSpanishMessages } from '@/components/form/selectSpanishMessages';
import { formatoCop } from '../../utils/pedidoFormato';
import { ALCANCES, buscarProductos, estaAgotado } from '../utils/ventaCalculo';
import { tieneOpciones } from '../utils/opciones';
import ProductoImagen from './ProductoImagen';

const MAXIMO_SUGERENCIAS = 40;

const renderSugerencia = (p) => (
  <div className="d-flex align-items-center gap-3">
    <ProductoImagen producto={p} className="avatar-sm border flex-shrink-0" />
    <div className="flex-grow-1 np-recorte">
      <div className="fw-semibold text-truncate">{p.nombre}</div>
      <div className="text-muted fs-12 text-truncate">{[p.referencia, p.codigo_barras, p.categoria].filter(Boolean).join(' · ')}</div>
    </div>
    {tieneOpciones(p) && <Badge bg="primary-subtle" text="primary" className="d-none d-sm-inline">Opciones</Badge>}
    <div className="text-end">
      <div className="text-primary fw-bold">{formatoCop(p.precio)}</div>
      {p.maneja_inventario && (
        <div className={`fs-12 ${estaAgotado(p) ? 'text-danger' : 'text-muted'}`}>{estaAgotado(p) ? 'Agotado' : `${p.disponible} und`}</div>
      )}
    </div>
  </div>
);

const sinIndicadores = {
  DropdownIndicator: () => <kbd className="me-2 fs-11">F2</kbd>,
  IndicatorSeparator: null,
};

const enEscritorio = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 992px)').matches;

/** Select inteligente de productos: filtra al escribir, admite lector de códigos y se abre con F2. */
const BuscadorProductos = ({ productos, loading, movil = false, onSeleccionar }) => {
  const selectRef = useRef(null);
  const [texto, setTexto] = useState('');
  const [alcance, setAlcance] = useState('todo');

  useEffect(() => {
    const alPresionar = (e) => {
      if (e.key !== 'F2') return;
      e.preventDefault();
      selectRef.current?.focus();
    };
    window.addEventListener('keydown', alPresionar);
    return () => window.removeEventListener('keydown', alPresionar);
  }, []);

  const escanear = () => {
    setAlcance('codigo');
    selectRef.current?.focus();
  };

  return (
    <div className="np-busqueda">
      <div className="d-flex gap-2">
        <div className="flex-grow-1 np-recorte">
          <ReactSelect
            ref={selectRef}
            autoFocus={enEscritorio()}
            classNamePrefix="react-select"
            className="np-buscador"
            aria-label="Buscar productos"
            placeholder={
              <span className="d-flex align-items-center gap-2">
                <IconifyIcon icon="iconamoon:search" className="fs-20 flex-shrink-0" />
                <span className="text-truncate">
                  {alcance === 'codigo'
                    ? 'Escanea o escribe el código de barras…'
                    : movil ? 'Nombre, código o referencia' : 'Buscar por nombre, código de barras o referencia…'}
                </span>
              </span>
            }
            options={buscarProductos(productos, texto, alcance).slice(0, MAXIMO_SUGERENCIAS)}
            filterOption={null}
            value={null}
            inputValue={texto}
            onInputChange={(valor, { action }) => {
              if (action === 'input-change') setTexto(valor);
              if (action === 'set-value') setTexto('');
            }}
            onChange={(producto) => producto && onSeleccionar(producto, texto)}
            getOptionValue={(p) => String(p.id)}
            getOptionLabel={(p) => p.nombre}
            formatOptionLabel={renderSugerencia}
            isOptionDisabled={estaAgotado}
            isLoading={loading}
            openMenuOnFocus={false}
            components={sinIndicadores}
            noOptionsMessage={() => 'No hay productos que coincidan'}
            loadingMessage={() => 'Cargando productos…'}
            screenReaderStatus={({ count }) => `${count} resultados disponibles`}
            ariaLiveMessages={selectSpanishMessages}
          />
        </div>
        <Button variant="light" className="np-escanear d-flex align-items-center gap-2" onClick={escanear} aria-label="Escanear">
          <IconifyIcon icon="mdi:barcode-scan" className="fs-20" />
          {!movil && <span>Escanear</span>}
        </Button>
      </div>
      <div className="np-alcances">
        {!movil && <span className="text-muted fs-13">Buscar en:</span>}
        {ALCANCES.map((a) => (
          <Button key={a.id} size="sm" variant={alcance === a.id ? 'primary' : 'outline-secondary'} className="rounded-pill text-nowrap" aria-pressed={alcance === a.id} onClick={() => setAlcance(a.id)}>
            {a.label}
          </Button>
        ))}
      </div>
    </div>
  );
};

export default BuscadorProductos;
