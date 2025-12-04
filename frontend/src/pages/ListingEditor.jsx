import React, {useState} from 'react'
import axios from 'axios'
import { useNavigate } from 'react-router-dom'

export default function ListingEditor() {
  const [title, setTitle] = useState('')
  const [price, setPrice] = useState('')
  const [size, setSize] = useState('')
  const [description, setDescription] = useState('')
  const [files, setFiles] = useState([])
  const [previews, setPreviews] = useState([])
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  const onFiles = (e) => {
    const f = Array.from(e.target.files || [])
    setFiles(f)
    const p = f.map(file => ({name: file.name, url: URL.createObjectURL(file)}))
    setPreviews(p)
  }

  const removePreview = (idx) => {
    const f = files.slice(); f.splice(idx,1); setFiles(f)
    const p = previews.slice(); p.splice(idx,1); setPreviews(p)
  }

  const submit = async () => {
    setError('')
    if(!title || !price) return setError('Title and price are required')
    setUploading(true)
    try{
      let imageUrls = []
      if(files.length){
        const fd = new FormData()
        files.forEach(f => fd.append('images', f))
        const up = await axios.post('/api/upload-images', fd, {headers: {'Content-Type':'multipart/form-data'}})
        if(up.data && up.data.files) imageUrls = up.data.files
      }
      const create = await axios.post('/api/listing', {title, price, size, description, images: imageUrls})
      if(create.data && create.data.listing){
        const id = create.data.listing.id
        navigate(`/listing/${id}`)
      } else {
        setError('Failed to create listing')
      }
    }catch(err){
      console.error(err)
      setError(err?.response?.data?.error || err.message || 'Upload failed')
    }finally{setUploading(false)}
  }

  return (
    <div className="container">
      <div className="listing-editor card">
        <div className="editor-hero">
          <div>
            <h2>Create a new listing</h2>
            <p className="muted">Add photos, set a clear title and price to attract buyers. You can upload multiple images.</p>
          </div>
        </div>

        <div className="editor-body">
          <div className="form-col">
            <div className="form-row">
              <label>Title</label>
              <input className="input" value={title} onChange={e=>setTitle(e.target.value)} />
            </div>
            <div className="form-row two-up">
              <div>
                <label>Price (UGX)</label>
                <input className="input" value={price} onChange={e=>setPrice(e.target.value)} />
              </div>
              <div>
                <label>Size / Area</label>
                <input className="input" value={size} onChange={e=>setSize(e.target.value)} placeholder="e.g., 50 decimals" />
              </div>
            </div>
            <div className="form-row">
              <label>Description</label>
              <textarea className="input" value={description} onChange={e=>setDescription(e.target.value)} rows={6} />
            </div>

            {error && <div className="error" style={{marginTop:12}}>{error}</div>}

            <div className="actions-row">
              <button className="btn-primary" onClick={submit} disabled={uploading}>{uploading ? 'Uploading...' : 'Create listing'}</button>
              <button className="btn-ghost" onClick={()=>{ setTitle(''); setPrice(''); setSize(''); setDescription(''); setFiles([]); setPreviews([]) }}>Clear</button>
            </div>
          </div>

          <div className="media-col">
            <label className="label">Images</label>
            <div className="dropzone">
              <input type="file" multiple accept="image/*" onChange={onFiles} />
              <div className="drop-help">Drag & drop images here, or click to select</div>
            </div>

            {previews.length > 0 && (
              <div className="preview-grid">
                {previews.map((p,idx)=> (
                  <div key={idx} className="preview-item">
                    <img src={p.url} alt={p.name} />
                    <button onClick={()=>removePreview(idx)}>x</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
