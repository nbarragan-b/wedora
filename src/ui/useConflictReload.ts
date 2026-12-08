import { useState } from 'react';

/**
 * Para pantallas de edición. El formulario guarda la versión (updated_at) que leyó al abrirse y solo
 * se rearma si al guardar resulta que otro lo cambió: se recarga, se muestra el aviso y se vuelve a armar
 * con lo último guardado. Si llegan cambios por tiempo real mientras se edita, no se pierde lo escrito.
 */
export function useConflictReload(reload: () => Promise<unknown>) {
  const [conflict, setConflict] = useState(false);
  const [key, setKey] = useState(0);
  const onConflict = async () => {
    setConflict(true);
    await reload();
    setKey((k) => k + 1);
  };
  return { key, conflict, onConflict };
}
