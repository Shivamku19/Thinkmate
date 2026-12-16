import React, { Suspense, lazy, useState } from 'react'
import Sidebar from './components/Sidebar';
import { Route, Routes, useLocation } from 'react-router-dom';
import ChatBox from './components/ChatBox';
import { assets } from './assets/assets';
import './assets/prism.css'
import Loading from './pages/Loading';
import { useAppContext } from './context/AppContext';
import {Toaster} from 'react-hot-toast'

const Credits = lazy(() => import('./pages/credits'));
const Community = lazy(() => import('./pages/community'));
const Login = lazy(() => import('./pages/login'));


const App = () => {

  const {user,loadingUser} = useAppContext()

  const [isMenuOpen,setIsMenuOpen]=useState(false);
  const {pathname}=useLocation()

  if(pathname==='/loading' || loadingUser)return <Loading/>


  return(
        <>
        <Toaster/>
        {!isMenuOpen && 
  <img
    src={assets.menu_icon}
    className="absolute top-3 left-3 w-8 h-8 cursor-pointer not-dark:invert z-50"
    onClick={() => setIsMenuOpen(true)}
    alt="Open Sidebar"
  />
}

  {user ? (
    <div className="dark:bg-linear-to-b dark:from-[#242124] dark:to-[#000000] dark:text-white">

        <div className="flex h-screen w-screen">
          <Sidebar isMenuOpen={isMenuOpen} setIsMenuOpen={setIsMenuOpen}/>

          <Suspense fallback={<Loading />}>
            <Routes>
              <Route path="/" element={<ChatBox />} />
              <Route path="/credits" element={<Credits />} />
              <Route path="/community" element={<Community />} />
            </Routes>
          </Suspense>
        </div>
      </div>
  ) : (
    <div className='bg-linear-to-b dark:from-[#242124] dark:to-[#000000] flex items-center justify-center h-screen w-screen'>
      <Suspense fallback={<Loading />}>
        <Login />
      </Suspense>
    </div>
  )}

      
    </>

  )
}
export default App;