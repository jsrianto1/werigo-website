"use client";
import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useState } from "react";
import { Bold, Italic, Underline, Strikethrough, List, ListOrdered, Quote, Link2, Undo2, Redo2, Minus, ImagePlus } from "lucide-react";
import { articleImageAttrs, parseRichBody, safeArticleLink } from "@/lib/articleRichText";
import { articleEditorExtensions } from "@/lib/articleEditorExtensions";
import { MediaPicker } from "./MediaPicker";
import "./article-editor.css";
type Props = {
  value:string; onChange:(value:string)=>void; disabled:boolean;
  images:{src:string;name:string}[]; onUpload:(file:File)=>Promise<string|null>;
};
export function ArticleEditor({value,onChange,disabled,images,onUpload}:Props) {
  const [url,setUrl]=useState("");const [linkOpen,setLinkOpen]=useState(false);const [linkError,setLinkError]=useState("");
  const [imageOpen,setImageOpen]=useState(false);const [imageSrc,setImageSrc]=useState("");const [imageAlt,setImageAlt]=useState("");const [imageError,setImageError]=useState("");
  const editor=useEditor({extensions:articleEditorExtensions,content:parseRichBody(value),immediatelyRender:false,editable:!disabled,
    editorProps:{attributes:{"aria-label":"Article body","role":"textbox","aria-multiline":"true","class":"werigo-article-editor"}},
    onUpdate:({editor})=>onChange(JSON.stringify(editor.getJSON()))});
  useEffect(()=>{editor?.setEditable(!disabled,false);},[editor,disabled]);
  useEffect(()=>{if(editor&&JSON.stringify(editor.getJSON())!==value)editor.commands.setContent(parseRichBody(value),{emitUpdate:false});},[editor,value]);
  const cls="inline-flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-ink hover:bg-primary-faint focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40";
  if(!editor)return <div className="min-h-[360px] p-5 text-sm text-ink-soft">Loading article editor…</div>;
  const activeEditor=editor;
  function applyLink(){
    const href=url.trim();
    if(!safeArticleLink(href)){setLinkError("Use an HTTPS link or a Werigo page path.");return;}
    if(activeEditor.state.selection.empty&&!activeEditor.isActive("link")){setLinkError("Select the text you want to turn into a link first.");return;}
    if(!activeEditor.chain().focus().extendMarkRange("link").setLink({href}).run()){setLinkError("This link couldn't be applied to the selected text.");return;}
    setLinkOpen(false);
  }
  function addImage(){
    const attrs=articleImageAttrs.safeParse({src:imageSrc,alt:imageAlt});
    if(!attrs.success){setImageError("Choose an image and write a short description (alt text).");return;}
    if(!activeEditor.chain().focus().setTextSelection(activeEditor.state.selection.to).insertContent({type:"image",attrs:attrs.data}).run()){
      setImageError("Place the cursor where you want to add the image and try again.");return;
    }
    setImageSrc("");setImageAlt("");setImageError("");setImageOpen(false);
  }
  const controls=[
    {name:"Undo",Icon:Undo2,run:()=>editor.chain().focus().undo().run()},
    {name:"Redo",Icon:Redo2,run:()=>editor.chain().focus().redo().run()},
    {name:"Bold",Icon:Bold,run:()=>editor.chain().focus().toggleBold().run()},
    {name:"Italic",Icon:Italic,run:()=>editor.chain().focus().toggleItalic().run()},
    {name:"Underline",Icon:Underline,run:()=>editor.chain().focus().toggleUnderline().run()},
    {name:"Strikethrough",Icon:Strikethrough,run:()=>editor.chain().focus().toggleStrike().run()},
    {name:"Bulleted list",Icon:List,run:()=>editor.chain().focus().toggleBulletList().run()},
    {name:"Numbered list",Icon:ListOrdered,run:()=>editor.chain().focus().toggleOrderedList().run()},
    {name:"Quote",Icon:Quote,run:()=>editor.chain().focus().toggleBlockquote().run()},
    {name:"Divider",Icon:Minus,run:()=>editor.chain().focus().setHorizontalRule().run()},
  ];
  return <div className="overflow-hidden rounded-2xl border border-line bg-card"><div className="flex flex-wrap items-center gap-1 border-b border-line p-2" role="toolbar" aria-label="Article formatting">
    <select className="h-9 rounded-lg border border-line bg-card px-2 text-xs" aria-label="Text style" disabled={disabled} defaultValue="" onChange={e=>{if(e.target.value==="p")editor.chain().focus().setParagraph().run();else editor.chain().focus().toggleHeading({level:Number(e.target.value) as 2|3}).run();e.target.value="";}}><option value="" disabled>Text style</option><option value="p">Paragraph</option><option value="2">Section heading</option><option value="3">Subheading</option></select>
    {controls.map(({name,Icon,run})=><button type="button" key={name} title={name} aria-label={name} className={cls} disabled={disabled} onClick={run}><Icon size={16}/></button>)}
    <button type="button" className={cls} disabled={disabled} title="Add or edit link" aria-label="Add or edit link" aria-expanded={linkOpen} onClick={()=>{setUrl(editor.getAttributes("link").href??"");setLinkOpen(!linkOpen);setImageOpen(false);setLinkError("");}}><Link2 size={16}/></button>
    <button type="button" className={cls+" gap-1.5 text-xs font-semibold"} disabled={disabled} aria-expanded={imageOpen} onClick={()=>{setImageOpen(!imageOpen);setLinkOpen(false);}}><ImagePlus size={16} aria-hidden="true"/>Add image</button>
  </div>{linkOpen&&<div className="flex flex-wrap gap-2 border-b border-line p-3">
    <input aria-label="Link address" placeholder="https://… or /fleet" className="min-w-0 flex-1 rounded-lg border border-line px-3 py-2 text-sm" maxLength={1000} value={url} onChange={e=>setUrl(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();applyLink();}}}/>
    <button type="button" className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white" onClick={applyLink}>Apply link</button>
    <button type="button" className={cls} onClick={()=>{editor.chain().focus().extendMarkRange("link").unsetLink().run();setLinkOpen(false);}}>Remove link</button>
    {linkError&&<p role="alert" className="w-full text-xs text-danger">{linkError}</p>}
  </div>}
  {imageOpen&&<div className="space-y-3 border-b border-line p-3">
    <MediaPicker compact label="Image in article body" images={images} value={imageSrc} alt={imageAlt} disabled={disabled} onSelect={src=>{setImageSrc(src);setImageError("");}} onUpload={async file=>{const src=await onUpload(file);if(src){setImageSrc(src);setImageError("");}}}/>
    <label className="block space-y-1 text-xs font-semibold"><span>Image description (alt text)</span><input className="w-full rounded-lg border border-line px-3 py-2 text-sm" maxLength={200} value={imageAlt} onChange={e=>setImageAlt(e.target.value)}/></label>
    <div className="flex gap-2"><button type="button" className="rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white" disabled={disabled} onClick={addImage}>Insert image</button><button type="button" className={cls} onClick={()=>{setImageOpen(false);editor.commands.focus();}}>Cancel</button></div>
    {imageError&&<p role="alert" className="text-xs text-danger">{imageError}</p>}
  </div>}
  <EditorContent editor={editor}/></div>;
}
