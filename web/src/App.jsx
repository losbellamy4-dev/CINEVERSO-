import React, { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import Header from './components/Header.jsx';
import MobileNav from './components/MobileNav.jsx';
import Footer from './components/Footer.jsx';
import CursorFX from './components/CursorFX.jsx';
import GlobalSearch from './components/GlobalSearch.jsx';
import AIWidget from './components/AIWidget.jsx';
import { PageLoader } from './components/Feedback.jsx';

const Home = lazy(() => import('./pages/Home.jsx'));
const Movies = lazy(() => import('./pages/Movies.jsx'));
const MovieDetail = lazy(() => import('./pages/MovieDetail.jsx'));
const Categories = lazy(() => import('./pages/Categories.jsx'));
const Category = lazy(() => import('./pages/Category.jsx'));
const Cinemas = lazy(() => import('./pages/Cinemas.jsx'));
const WhereToWatch = lazy(() => import('./pages/WhereToWatch.jsx'));
const Recommender = lazy(() => import('./pages/Recommender.jsx'));
const Favorites = lazy(() => import('./pages/Favorites.jsx'));
const AIPage = lazy(() => import('./pages/AIPage.jsx'));
const Person = lazy(() => import('./pages/Person.jsx'));
const Status = lazy(() => import('./pages/Status.jsx'));
const NotFound = lazy(() => import('./pages/NotFound.jsx'));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
      <a href="#main" className="skip-link">Saltar al contenido</a>
      <CursorFX />
      <Header />
      <ScrollToTop />
      <main id="main" className="app-main">
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/peliculas" element={<Movies />} />
            <Route path="/pelicula/:id" element={<MovieDetail />} />
            <Route path="/categorias" element={<Categories />} />
            <Route path="/categoria/:slug" element={<Category />} />
            <Route path="/cines" element={<Cinemas />} />
            <Route path="/donde-ver" element={<WhereToWatch />} />
            <Route path="/recomendador" element={<Recommender />} />
            <Route path="/favoritos" element={<Favorites />} />
            <Route path="/ai" element={<AIPage />} />
            <Route path="/persona/:id" element={<Person />} />
            <Route path="/estado" element={<Status />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
      <GlobalSearch />
      <AIWidget />
      <MobileNav />
    </>
  );
}
