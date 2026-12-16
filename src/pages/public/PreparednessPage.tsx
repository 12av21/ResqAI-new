import React, { useState } from 'react';
import { CheckSquare, ShieldAlert } from 'lucide-react';
import preparednessKitImg from '../../assets/images/preparedness_emergency_kit_1797447761361.jpg';
import { PublicLayout } from '../../components/PublicLayout';
import { offlineSafetyGuide } from '../../lib/resqAiClient';
import { DISASTER_CATEGORY_LABELS, DisasterCategory } from '../../types/domain';

const GO_BAG_ITEMS = [
  '3-day supply of clean drinking water (3 liters per person per day) and non-perishable food',
  'First-aid kit, prescription medications, antiseptic wipes, and trauma bandage',
  'High-capacity power bank, USB charging cables, and hand-crank or battery flashlight',
  'Waterproof pouch with copies of identification, medical records, and emergency contacts',
  'Dust masks (N95), whistle for signaling rescuers, multi-tool, and thermal blanket',
  'Installed ResQAI Progressive Web App for offline SOS queue access without internet',
];

export const PreparednessPage: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<DisasterCategory>(
    DisasterCategory.FLOOD
  );

  return (
    <PublicLayout>
      <section className="bg-[#0A223C] text-white py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#FCA5A5]">
            Disaster Preparedness
          </p>
          <h1 className="font-display font-bold text-3xl sm:text-4xl">
            Life-saving action guides available online and offline
          </h1>
          <p className="text-base text-slate-200 max-w-3xl">
            Review hazard-specific response protocols and assemble your household readiness kit
            before an emergency strikes.
          </p>
        </div>
      </section>

      <section className="py-14 bg-[#F4F7FB]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          {/* Interactive Hazard Protocols */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
            <div>
              <h2 className="font-display font-bold text-2xl text-[#0A223C]">
                Hazard-Specific Survival Protocols
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                Select a disaster category to review immediate protective actions.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {Object.values(DisasterCategory).map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0A223C] text-white border-[#0A223C]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {DISASTER_CATEGORY_LABELS[cat]}
                  </button>
                );
              })}
            </div>

            <div className="bg-[#F4F7FB] border border-slate-200 rounded-xl p-5">
              <div className="flex items-center gap-2 text-[#D92D20] mb-3">
                <ShieldAlert className="w-5 h-5" />
                <h3 className="font-display font-bold text-lg text-[#0A223C]">
                  {DISASTER_CATEGORY_LABELS[selectedCategory]} Response Checklist
                </h3>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm text-slate-700 leading-relaxed">
                {offlineSafetyGuide(selectedCategory)}
              </pre>
            </div>
          </div>

          {/* Emergency Kit & Readiness */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <div className="lg:col-span-5">
              <img
                src={preparednessKitImg}
                alt="Prepared emergency response go-bag supplies"
                className="w-full h-72 object-cover rounded-xl border border-slate-200"
              />
            </div>
            <div className="lg:col-span-7 space-y-4">
              <h2 className="font-display font-bold text-2xl text-[#0A223C]">
                72-Hour Emergency Go-Bag Essentials
              </h2>
              <p className="text-sm text-slate-600">
                Keep these essentials packed in an accessible waterproof bag so your household can
                evacuate within 60 seconds.
              </p>
              <ul className="space-y-2.5">
                {GO_BAG_ITEMS.map((item) => (
                  <li key={item} className="flex items-start gap-2.5 text-sm text-slate-700">
                    <CheckSquare className="w-4 h-4 text-[#067647] shrink-0 mt-1" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
};
