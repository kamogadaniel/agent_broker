import React, {useEffect, useState} from 'react'
import { useParams } from 'react-router-dom'
import axios from 'axios'

export default function Listing(){
  const {id} = useParams()
  const [listing, setListing] = useState(null)
  useEffect(()=>{
    axios.get(`/api/listing/${id}`).then(r=>setListing(r.data)).catch(()=>{})
  },[id])

  if(!listing) return <div className="container">Loading...</div>

  return (
    <div className="container listing-detail">
      <h2>{listing.title}</h2>
      <div className="gallery">
        <img className="main" src={listing.images[0] || '/images/placeholder.jpg'} alt="main" />
        <div className="thumbs">
          {listing.images.map((img,i)=> <img key={i} src={img} alt={`thumb-${i}`} />)}
        </div>
      </div>
      <p>{listing.description}</p>
      <div className="meta">Price: UGX {listing.price.toLocaleString()} • {listing.size}</div>
      <div className="actions">
        <a className="loc-btn" href={`https://www.google.com/maps/search/?api=1&query=${listing.lat},${listing.lng}`} target="_blank" rel="noreferrer">Open location</a>
        <button onClick={()=>{window.location.href='/packages'}}>Advertise / Buy through us</button>
      </div>
    </div>
  )
}
