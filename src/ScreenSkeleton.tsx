import './ScreenSkeleton.css'

// Плейсхолдеры-скелетоны при первой загрузке экрана и ленивом переключении
export default function ScreenSkeleton() {
  return (
    <div className="screen-skeleton" aria-busy="true" aria-label="Загрузка экрана">
      <div className="skel-bar title" />
      <div className="skel-bar search" />
      <div className="skel-card" />
      <div className="skel-card" />
      <div className="skel-card" />
    </div>
  )
}
