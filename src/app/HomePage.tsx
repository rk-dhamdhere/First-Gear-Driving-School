import { useEffect } from 'react'
import Hero from '@/features/public/home/Hero'
import HomeSections from '@/features/public/home/HomeSections'
import { startHomeMotion } from '@/lib/motion'

function HomePage() {
  useEffect(() => startHomeMotion(), [])

  return (
    <>
      <Hero />
      <HomeSections />
    </>
  )
}

export default HomePage
