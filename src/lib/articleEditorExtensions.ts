import { Node } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { articleImageAttrs, safeArticleLink } from "@/lib/articleRichText";

const bodyImage = Node.create({
  name:"image", group:"block", atom:true, draggable:true,
  addAttributes(){return {src:{},alt:{default:""}};},
  // Images come from the CMS picker, not arbitrary pasted HTML.
  renderHTML({node}){
    const image=articleImageAttrs.safeParse(node.attrs);
    return image.success?["img",image.data]:["span",{},"Image unavailable"];
  },
});

export const articleEditorExtensions = [
  StarterKit.configure({heading:{levels:[2,3]},code:false,codeBlock:false,
    link:{openOnClick:false,autolink:false,isAllowedUri:safeArticleLink}}),
  bodyImage,
];
