/** /admin/media — the Media Library as a standalone admin page. */
import { AdminHead } from '../kit';
import MediaLibrary from './MediaLibrary';
import s from './editor.module.css';

export default function MediaPage() {
  return (
    <div className={s.mediaPage}>
      <AdminHead title="Մեդիա գրադարան" />
      <p className={s.hint} style={{ marginTop: 0 }}>JPEG, PNG կամ WebP, մինչև 8 ՄԲ։ Ֆայլերը ստուգվում և վերակոդավորվում են WebP ձևաչափով։ Կայքում օգտագործվող նկարները ջնջել հնարավոր չէ։</p>
      <MediaLibrary />
    </div>
  );
}
